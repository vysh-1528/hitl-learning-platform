-- ============================================
-- HITL Platform - Database Setup Script
-- Run this manually if auto-setup fails
-- ============================================

-- 1. Create database
CREATE DATABASE IF NOT EXISTS hitl_platform;
USE hitl_platform;

-- 2. Users table (admin accounts only)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,  -- bcrypt hashed
  role ENUM('admin') DEFAULT 'admin',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Videos table
CREATE TABLE IF NOT EXISTS videos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  filename VARCHAR(255) NOT NULL,   -- stored filename on disk
  filepath VARCHAR(500) NOT NULL,   -- URL path e.g. /uploads/xxx.mp4
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Seed default admin
-- Password: Admin@123 (bcrypt hash below)
INSERT IGNORE INTO users (username, password, role)
VALUES (
  'admin',
  '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', -- Admin@123
  'admin'
);

-- ============================================
-- Useful queries for debugging
-- ============================================

-- View all videos
-- SELECT * FROM videos ORDER BY created_at DESC;

-- View all users
-- SELECT id, username, role, created_at FROM users;

-- Delete a video by ID
-- DELETE FROM videos WHERE id = 1;
