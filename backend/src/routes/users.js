const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { client } = require('../db');

const router = express.Router();

router.post('/register', async (req, res) => {
  const { username, display_name, bio, avatar_url } = req.body;
  
  if (!username) {
    return res.status(400).json({ error: 'Username is required' });
  }

  try {
    // Check uniqueness
    const userCheck = await client.execute(
      'SELECT username FROM users_by_username WHERE username = ?',
      [username],
      { prepare: true }
    );

    if (userCheck.rowLength > 0) {
      return res.status(409).json({ error: 'Username already exists' });
    }

    const userId = uuidv4();
    const now = new Date();

    // Insert to both tables (batch)
    const queries = [
      {
        query: 'INSERT INTO users (user_id, username, display_name, bio, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        params: [userId, username, display_name, bio || null, avatar_url || null, now]
      },
      {
        query: 'INSERT INTO users_by_username (username, user_id) VALUES (?, ?)',
        params: [username, userId]
      }
    ];

    await client.batch(queries, { prepare: true });

    res.status(201).json({ user_id: userId, username });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/users/:username', async (req, res) => {
  const { username } = req.params;

  try {
    // 1. Get user_id by username
    const lookup = await client.execute(
      'SELECT user_id FROM users_by_username WHERE username = ?',
      [username],
      { prepare: true }
    );

    if (lookup.rowLength === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const userId = lookup.rows[0].user_id;

    // 2. Get user info
    const userResult = await client.execute(
      'SELECT * FROM users WHERE user_id = ?',
      [userId],
      { prepare: true }
    );

    const user = userResult.rows[0];

    // For followers count etc., we could count but Scylla doesn't support easy count on partition keys without ALLOW FILTERING
    // Usually we have another counter table. The prompt says we can return dummy or missing count for simplicity
    // or run a basic query if small. But let's return profile info.

    res.json({
      user_id: user.user_id,
      username: user.username,
      display_name: user.display_name,
      bio: user.bio,
      avatar_url: user.avatar_url,
      created_at: user.created_at
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
