// ============================================
// middleware/auth.js - JWT Authentication
// ============================================
const jwt = require('jsonwebtoken');
require('dotenv').config();

/**
 * Middleware to verify JWT token and protect admin routes
 * Attach decoded user info to req.user if valid
 */
function authenticateToken(req, res, next) {
  // Get token from Authorization header: "Bearer <token>"
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. No token provided.'
    });
  }

  try {
    // Verify and decode token
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'hitl_secret');
    req.user = decoded; // Attach user info to request
    next();
  } catch (error) {
    return res.status(403).json({
      success: false,
      message: 'Invalid or expired token. Please login again.'
    });
  }
}

module.exports = { authenticateToken };
