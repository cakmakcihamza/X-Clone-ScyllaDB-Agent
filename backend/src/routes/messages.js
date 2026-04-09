const express = require('express');
const { types } = require('cassandra-driver');
const { client } = require('../db');

const router = express.Router();

function getConversationId(ida, idb) {
  // Sort uuids to make a deterministic conversation_id
  const arr = [ida.toString(), idb.toString()].sort();
  return `${arr[0]}_${arr[1]}`;
}

router.post('/messages', async (req, res) => {
  const { sender_id, receiver_id, content } = req.body;

  if (!sender_id || !receiver_id || !content) {
    return res.status(400).json({ error: 'sender_id, receiver_id, and content required' });
  }

  try {
    const convoId = getConversationId(sender_id, receiver_id);
    const messageId = types.TimeUuid.now();

    // fetch sender username for denormalization
    const userResult = await client.execute('SELECT username FROM users WHERE user_id = ?', [sender_id], { prepare: true });
    const senderUsername = userResult.rowLength > 0 ? userResult.rows[0].username : 'Unknown';

    await client.execute(
      'INSERT INTO direct_messages (conversation_id, message_id, sender_id, sender_username, content) VALUES (?, ?, ?, ?, ?)',
      [convoId, messageId, sender_id, senderUsername, content],
      { prepare: true }
    );

    res.status(201).json({ status: 'sent', message_id: messageId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/messages/:user1/:user2', async (req, res) => {
  const { user1, user2 } = req.params;
  const cursor = req.query.cursor;

  try {
    const convoId = getConversationId(user1, user2);

    const fetchOptions = { prepare: true, fetchSize: 50 };
    if (cursor) {
      fetchOptions.pageState = Buffer.from(cursor, 'hex');
    }

    const result = await client.execute(
      'SELECT * FROM direct_messages WHERE conversation_id = ?',
      [convoId],
      fetchOptions
    );

    res.json({
      messages: result.rows,
      next_cursor: result.pageState ? result.pageState.toString('hex') : null
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
