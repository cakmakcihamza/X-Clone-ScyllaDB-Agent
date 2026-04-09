const express = require('express');
const { types } = require('cassandra-driver');
const { client } = require('../db');

const router = express.Router();

router.post('/tweets', async (req, res) => {
  const { user_id, content } = req.body;

  if (!user_id || !content || content.length > 280) {
    return res.status(400).json({ error: 'Invalid tweet content or user_id' });
  }

  try {
    // 1. Get user info for denormalization
    const userResult = await client.execute(
      'SELECT username, avatar_url FROM users WHERE user_id = ?',
      [user_id],
      { prepare: true }
    );
    
    if (userResult.rowLength === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { username, avatar_url } = userResult.rows[0];
    const tweetId = types.TimeUuid.now();
    
    const queries = [];

    // 2. Add to user's timeline
    queries.push({
      query: 'INSERT INTO tweets_by_user (user_id, tweet_id, content) VALUES (?, ?, ?)',
      params: [user_id, tweetId, content]
    });

    // 3. Extract hashtags and add to bucket
    const dbDate = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    const matches = content.match(/#[\w\u0590-\u05ff]+/g) || [];
    const hashtags = [...new Set(matches.map(tag => tag.slice(1).toLowerCase()))];
    hashtags.push('__global__'); // Force global feed insertion
    
    for (const tag of hashtags) {
      queries.push({
        query: 'INSERT INTO tweets_by_hashtag (hashtag, bucket, tweet_id, user_id, username, content) VALUES (?, ?, ?, ?, ?, ?)',
        params: [tag, dbDate, tweetId, user_id, username, content]
      });
    }

    // 4. Fanout: write to author's followers' home_timeline
    // Note: In real app, we might handle this asynchronously or in a worker if follower count is high.
    // Here we'll do simple inline fanout.
    const followersResult = await client.execute(
      'SELECT follower_id FROM followers WHERE user_id = ?',
      [user_id],
      { prepare: true }
    );

    // Write to author's own timeline as well!
    queries.push({
      query: 'INSERT INTO home_timeline (user_id, tweet_id, author_id, author_username, author_avatar, content) VALUES (?, ?, ?, ?, ?, ?)',
      params: [user_id, tweetId, user_id, username, avatar_url, content]
    });

    for (const row of followersResult.rows) {
      queries.push({
        query: 'INSERT INTO home_timeline (user_id, tweet_id, author_id, author_username, author_avatar, content) VALUES (?, ?, ?, ?, ?, ?)',
        params: [row.follower_id, tweetId, user_id, username, avatar_url, content]
      });
    }

    // Initialize like counter using the COUNTER type syntax
    queries.push({
      query: 'UPDATE tweet_likes SET like_count = like_count + 0 WHERE tweet_id = ?',
      params: [tweetId]
    });

    // Batches shouldn't combine COUNTER updates strictly in some older cassandra versions,
    // so we can execute the rest as batch and the counter separately.
    const standardQueries = queries.filter(q => !q.query.includes('COUNTER') && !q.query.includes('like_count'));
    const counterQueries = queries.filter(q => q.query.includes('like_count'));

    // Execute standard inserts
    // Batch limit is typically ~65535, we're safe here unless follower count is huge.
    // If it's huge, we'd need to chunk the batches.
    const CHUNK_SIZE = 50;
    for (let i = 0; i < standardQueries.length; i += CHUNK_SIZE) {
      await client.batch(standardQueries.slice(i, i + CHUNK_SIZE), { prepare: true });
    }

    // Execute counter inits
    for (const cq of counterQueries) {
      await client.execute(cq.query, cq.params, { prepare: true });
    }

    res.status(201).json({ tweet_id: tweetId.toString(), content });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users/:username/tweets', async (req, res) => {
  const { username } = req.params;
  const cursor = req.query.cursor;
  
  try {
    const lookup = await client.execute(
      'SELECT user_id FROM users_by_username WHERE username = ?',
      [username],
      { prepare: true }
    );

    if (lookup.rowLength === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const userId = lookup.rows[0].user_id;

    // Use pageState logic for cursor-based pagination
    const fetchOptions = { prepare: true, fetchSize: 20 };
    if (cursor) {
      fetchOptions.pageState = Buffer.from(cursor, 'hex');
    }

    const tweets = await client.execute(
      'SELECT * FROM tweets_by_user WHERE user_id = ?',
      [userId],
      fetchOptions
    );

    res.json({
      tweets: tweets.rows,
      next_cursor: tweets.pageState ? tweets.pageState.toString('hex') : null
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/timeline/:user_id', async (req, res) => {
  const { user_id } = req.params;
  const cursor = req.query.cursor;

  try {
    const fetchOptions = { prepare: true, fetchSize: 50 };
    if (cursor) {
      fetchOptions.pageState = Buffer.from(cursor, 'hex');
    }

    const feed = await client.execute(
      'SELECT * FROM home_timeline WHERE user_id = ?',
      [user_id],
      fetchOptions
    );

    res.json({
      tweets: feed.rows.map(r => ({ ...r, tweet_id_str: r.tweet_id.toString() })),
      next_cursor: feed.pageState ? feed.pageState.toString('hex') : null
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/tweets/:tweet_id/like', async (req, res) => {
  const { tweet_id } = req.params;

  try {
    await client.execute(
      'UPDATE tweet_likes SET like_count = like_count + 1 WHERE tweet_id = ?',
      [tweet_id],
      { prepare: true }
    );
    res.status(200).json({ status: 'liked' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/tweets/:tweet_id/likes', async (req, res) => {
  const { tweet_id } = req.params;

  try {
    const result = await client.execute(
      'SELECT like_count FROM tweet_likes WHERE tweet_id = ?',
      [tweet_id],
      { prepare: true }
    );

    const count = result.rowLength > 0 ? (result.rows[0].like_count ? result.rows[0].like_count.toNumber() : 0) : 0;
    
    res.json({ like_count: count });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
