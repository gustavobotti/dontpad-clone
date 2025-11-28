const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const path = require('path');
const compression = require('compression');
const helmet = require('helmet');
const storage = require('./storage');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Allow inline scripts for simplicity
}));
app.use(compression());
app.use(express.json({ limit: '1mb' })); // Limit for text content (~500k words)
app.use(express.static('public'));

// Initialize storage
storage.init().then(() => {
  console.log('Storage initialized');
}).catch(err => {
  console.error('Storage initialization failed:', err);
  process.exit(1);
});

// REST API for getting page content
app.get('/api/page/*', async (req, res) => {
  try {
    const pagePath = req.path.replace('/api/page/', '') || 'index';
    const data = await storage.getPageWithVersion(pagePath);
    res.json(data);
  } catch (error) {
    console.error('Error fetching page:', error);
    res.status(500).json({ error: 'Failed to fetch page' });
  }
});

// REST API for saving page content
app.post('/api/page/*', async (req, res) => {
  try {
    const pagePath = req.path.replace('/api/page/', '') || 'index';
    const { content, version, forceOverride, socketId } = req.body;
    
    // Validate content - don't save if undefined or invalid
    if (content === undefined || content === null) {
      console.log(`Rejected save for ${pagePath}: invalid content`);
      return res.status(400).json({ error: 'Invalid content' });
    }
    
    // Get current server state
    const currentData = await storage.getPageWithVersion(pagePath);
    
    console.log(`Save attempt for ${pagePath}: client version=${version}, server version=${currentData.version}, force=${forceOverride}`);
    
    // Check for conflicts if not forcing override
    if (!forceOverride) {
      // If client doesn't have version info or server version is ahead, there's a conflict
      if (version === undefined || currentData.version > version) {
        console.log(`Conflict detected for ${pagePath}`);
        return res.json({ 
          conflict: true, 
          serverContent: currentData.content,
          serverVersion: currentData.version
        });
      }
    }
    
    const newVersion = await storage.savePage(pagePath, content);
    console.log(`Saved ${pagePath} with new version ${newVersion}`);
    
    // Get all sockets in the room
    const roomSockets = await io.in(pagePath).fetchSockets();
    console.log(`Found ${roomSockets.length} sockets in room ${pagePath}`);
    
    // Broadcast to all connected clients viewing this page EXCEPT the sender
    for (const socket of roomSockets) {
      if (socket.id !== socketId) {
        console.log(`Sending update to socket ${socket.id}`);
        socket.emit('page-update', { content, version: newVersion });
      } else {
        console.log(`Skipping sender socket ${socket.id}`);
      }
    }
    
    res.json({ success: true, version: newVersion });
  } catch (error) {
    console.error('Error saving page:', error);
    res.status(500).json({ error: 'Failed to save page' });
  }
});

// Serve the home page
app.get('/', async (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Serve the editor page for any path
app.get('/*', async (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'editor.html'));
});

// Socket.io for real-time updates
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Join a page room
  socket.on('join-page', (pagePath) => {
    socket.join(pagePath);
    console.log(`Client ${socket.id} joined page: ${pagePath}`);
  });

  // Leave a page room
  socket.on('leave-page', (pagePath) => {
    socket.leave(pagePath);
    console.log(`Client ${socket.id} left page: ${pagePath}`);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, closing server...');
  server.close(async () => {
    await storage.close();
    process.exit(0);
  });
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:8547`);
});
