// ============================================
// server.js - HITL Platform Backend Server
// ============================================
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const { pool, initializeDatabase } = require('./db');
const { authenticateToken } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 5000;

// ============================================
// MIDDLEWARE SETUP
// ============================================
app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded videos as static files
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// ============================================
// MULTER CONFIG - Video Upload Settings
// ============================================
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir); // Save to /uploads folder
  },
  filename: (req, file, cb) => {
    // Unique filename: timestamp + original name (sanitized)
    const sanitized = file.originalname.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
    cb(null, `${Date.now()}_${sanitized}`);
  }
});

const fileFilter = (req, file, cb) => {
  // Allow only video files
  const allowedTypes = ['video/mp4', 'video/webm', 'video/ogg', 'video/avi', 'video/mov', 'video/quicktime'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Only video files are allowed (mp4, webm, ogg, avi, mov)'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 500 * 1024 * 1024 } // Max 500MB per video
});

// ============================================
// SEED ADMIN - Create default admin if none
// ============================================
async function seedAdmin() {
  try {
    const [rows] = await pool.query('SELECT * FROM users LIMIT 1');
    if (rows.length === 0) {
      const hashedPassword = await bcrypt.hash(
        process.env.ADMIN_PASSWORD || 'Admin@123',
        10
      );
      await pool.query(
        'INSERT INTO users (username, password, role) VALUES (?, ?, ?)',
        [process.env.ADMIN_USERNAME || 'admin', hashedPassword, 'admin']
      );
      console.log('✅ Default admin created: username=admin, password=Admin@123');
    }
  } catch (err) {
    console.error('❌ Admin seed error:', err.message);
  }
}

// ============================================
// ROUTES
// ============================================

// Health check
app.get('/', (req, res) => {
  res.json({ message: '🎬 HITL Platform API is running!', status: 'ok' });
});

// --------------------------------------------
// POST /login - Admin Authentication
// --------------------------------------------
app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    // Validate input
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    // Find user in database
    const [users] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
    if (users.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const user = users[0];

    // Compare password with bcrypt hash
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    // Generate JWT token (expires in 24 hours)
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      process.env.JWT_SECRET || 'hitl_secret',
      { expiresIn: '24h' }
    );

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: { id: user.id, username: user.username, role: user.role }
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ success: false, message: 'Server error during login' });
  }
});

// --------------------------------------------
// GET /videos - Public: Fetch all videos
// --------------------------------------------
app.get('/videos', async (req, res) => {
  try {
    const [videos] = await pool.query(
      'SELECT id, title, filename, filepath, created_at FROM videos ORDER BY created_at DESC'
    );
    res.json({ success: true, videos });
  } catch (error) {
    console.error('Fetch videos error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch videos' });
  }
});

// --------------------------------------------
// POST /upload - Admin Only: Upload a video
// --------------------------------------------
app.post('/upload', authenticateToken, upload.single('video'), async (req, res) => {
  try {
    const { title } = req.body;

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No video file uploaded' });
    }
    if (!title || title.trim() === '') {
      // Delete uploaded file if title missing
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: 'Video title is required' });
    }

    const filepath = `/uploads/${req.file.filename}`;

    // Save video record to database
    const [result] = await pool.query(
      'INSERT INTO videos (title, filename, filepath) VALUES (?, ?, ?)',
      [title.trim(), req.file.filename, filepath]
    );

    res.status(201).json({
      success: true,
      message: 'Video uploaded successfully',
      video: {
        id: result.insertId,
        title: title.trim(),
        filename: req.file.filename,
        filepath,
        created_at: new Date()
      }
    });

  } catch (error) {
    // Clean up uploaded file on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    console.error('Upload error:', error);
    res.status(500).json({ success: false, message: error.message || 'Upload failed' });
  }
});

// --------------------------------------------
// PUT /videos/:id - Admin Only: Edit video title
// --------------------------------------------
app.put('/videos/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!title || title.trim() === '') {
      return res.status(400).json({ success: false, message: 'Title cannot be empty' });
    }

    // Check video exists
    const [existing] = await pool.query('SELECT * FROM videos WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    // Update title
    await pool.query('UPDATE videos SET title = ? WHERE id = ?', [title.trim(), id]);

    res.json({ success: true, message: 'Video title updated successfully' });

  } catch (error) {
    console.error('Edit video error:', error);
    res.status(500).json({ success: false, message: 'Failed to update video' });
  }
});

// --------------------------------------------
// DELETE /videos/:id - Admin Only: Delete video
// --------------------------------------------
app.delete('/videos/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    // Check video exists
    const [existing] = await pool.query('SELECT * FROM videos WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    const video = existing[0];

    // Delete physical file from server
    const filePath = path.join(uploadsDir, video.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    // Delete from database
    await pool.query('DELETE FROM videos WHERE id = ?', [id]);

    res.json({ success: true, message: 'Video deleted successfully' });

  } catch (error) {
    console.error('Delete video error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete video' });
  }
});

// --------------------------------------------
// Global Error Handler
// --------------------------------------------
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, message: 'File too large. Max size is 500MB.' });
    }
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ success: false, message: err.message || 'Internal server error' });
});

// ============================================
// START SERVER
// ============================================
async function startServer() {
  try {
    await initializeDatabase();
    await seedAdmin();

    app.listen(PORT, () => {
      console.log(`\n🚀 HITL Platform Server running on http://localhost:${PORT}`);
      console.log(`📁 Uploads directory: ${uploadsDir}`);
      console.log(`🔐 Admin login: username=admin, password=Admin@123\n`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();
