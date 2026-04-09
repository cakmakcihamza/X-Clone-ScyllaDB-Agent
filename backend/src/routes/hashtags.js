const express = require('express');
const { client } = require('../db');

const router = express.Router();

router.get('/hashtags/:tag', async (req, res) => {
  const tag = req.params.tag.toLowerCase();
  // If date is passed, use it. Else default to today (UTC for simplicity)
  let dateQuery = req.query.date;
  if (!dateQuery) {
    dateQuery = new Date().toISOString().split('T')[0];
  }

  const cursor = req.query.cursor;

  try {
    const fetchOptions = { prepare: true, fetchSize: 50 };
    if (cursor) {
      fetchOptions.pageState = Buffer.from(cursor, 'hex');
    }

    const result = await client.execute(
      'SELECT * FROM tweets_by_hashtag WHERE hashtag = ? AND bucket = ?',
      [tag, dateQuery],
      fetchOptions
    );

    res.json({
      tweets: result.rows,
      next_cursor: result.pageState ? result.pageState.toString('hex') : null
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
