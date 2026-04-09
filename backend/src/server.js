const express = require('express');
const cors = require('cors');
const path = require('path');
const { connectAndMigrate, client } = require('./db');

const userRoutes = require('./routes/users');
const tweetRoutes = require('./routes/tweets');
const followRoutes = require('./routes/follow');
const hashtagRoutes = require('./routes/hashtags');
const messageRoutes = require('./routes/messages');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ type: '*/*' }));
app.use(express.urlencoded({ extended: true }));

// Evaluate Routes
app.use('/', userRoutes);
app.use('/', tweetRoutes);
app.use('/', followRoutes);
app.use('/', hashtagRoutes);
app.use('/', messageRoutes);

// Serve static Front-End
app.use(express.static(path.join(__dirname, '../frontend'))); // For Docker
app.use(express.static(path.join(__dirname, '../../frontend'))); // For Local

app.get('/health', async (req, res) => {
  try {
    // Check DB connection
    await client.execute('SELECT now() FROM system.local');
    res.status(200).json({ status: 'ok', db: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: 'disconnected' });
  }
});

// Start server
connectAndMigrate().then(() => {
  app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
  });
});
