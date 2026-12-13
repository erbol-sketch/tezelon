import jwt from 'jsonwebtoken';
import config from '../config/env.js';

/**
 * JWT содержит id пользователя и tokenVersion. При logout tokenVersion
 * увеличивается, и все ранее выданные токены становятся недействительными.
 */
const generateToken = (user) =>
  jwt.sign({ sub: user._id.toString(), tv: user.tokenVersion ?? 0 }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });

export const verifyToken = (token) => jwt.verify(token, config.jwt.secret);

export default generateToken;
