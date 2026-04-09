const express = require('express');
const { client } = require('../db');

const router = express.Router();

router.post('/follow', async (req, res) => {
  const { follower_id, followee_id } = req.body;

  if (!follower_id || !followee_id) {
    return res.status(400).json({ error: 'follower_id and followee_id are required' });
  }

  try {
    const now = new Date();
    
    const queries = [
      {
        query: 'INSERT INTO following (user_id, followee_id, followed_at) VALUES (?, ?, ?)',
        params: [follower_id, followee_id, now]
      },
      {
        query: 'INSERT INTO followers (user_id, follower_id, followed_at) VALUES (?, ?, ?)',
        params: [followee_id, follower_id, now]
      }
    ];

    await client.batch(queries, { prepare: true });
    
    res.status(201).json({ status: 'followed' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/unfollow', async (req, res) => {
  const { follower_id, followee_id } = req.body;

  if (!follower_id || !followee_id) {
    return res.status(400).json({ error: 'follower_id and followee_id are required' });
  }

  try {
    const queries = [
      {
        query: 'DELETE FROM following WHERE user_id = ? AND followee_id = ?',
        params: [follower_id, followee_id]
      },
      {
        query: 'DELETE FROM followers WHERE user_id = ? AND follower_id = ?',
        params: [followee_id, follower_id]
      }
    ];

    await client.batch(queries, { prepare: true });
    
    res.status(200).json({ status: 'unfollowed' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users/:user_id/following', async (req, res) => {
  const { user_id } = req.params;

  try {
    // 1. Fetch followee IDs
    const followingResult = await client.execute(
      'SELECT followee_id FROM following WHERE user_id = ?',
      [user_id],
      { prepare: true }
    );

    if (followingResult.rowLength === 0) {
      return res.json({ users: [] });
    }

    const followeeIds = followingResult.rows.map(row => row.followee_id);
    
    // 2. Fetch user infos (Simple loop for demo app, IN query is restricted in Scylla unless configured, so simple loop is safest and standard for nodejs scale)
    const userProfiles = [];
    for (const fId of followeeIds) {
      const uRes = await client.execute('SELECT user_id, username, display_name, avatar_url FROM users WHERE user_id = ?', [fId], { prepare: true });
      if (uRes.rowLength > 0) {
        userProfiles.push(uRes.rows[0]);
      }
    }

    res.json({ users: userProfiles });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users/:user_id/followers_count', async (req, res) => {
  const { user_id } = req.params;
  try {
    const result = await client.execute('SELECT follower_id FROM followers WHERE user_id = ?', [user_id], { prepare: true });
    res.json({ count: result.rowLength });
  } catch (err) {
    res.json({ count: 0 });
  }
});

module.exports = router;
