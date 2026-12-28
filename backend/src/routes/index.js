import { Router } from 'express';
import mongoose from 'mongoose';
import adminRoutes from './admin.routes.js';
import advertisementRoutes from './advertisement.routes.js';
import authRoutes from './auth.routes.js';
import categoryRoutes from './category.routes.js';
import locationRoutes from './location.routes.js';
import mapRoutes from './map.routes.js';
import notificationRoutes from './notification.routes.js';
import publicationRoutes from './publication.routes.js';
import reportRoutes from './report.routes.js';
import uploadRoutes from './upload.routes.js';
import userRoutes from './user.routes.js';
import walletRoutes from './wallet.routes.js';

const router = Router();

router.get('/health', (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    success: dbUp,
    message: dbUp ? 'OK' : 'Database unavailable',
    data: { uptime: Math.round(process.uptime()), database: dbUp ? 'connected' : 'disconnected' },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/locations', locationRoutes);
router.use('/advertisements', advertisementRoutes);
router.use('/publications', publicationRoutes);
router.use('/upload', uploadRoutes);
router.use('/map', mapRoutes);
router.use('/categories', categoryRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);
router.use('/wallet', walletRoutes);
router.use('/admin', adminRoutes);

export default router;
