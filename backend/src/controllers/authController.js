import { SESSION_COOKIE_NAME, getSessionCookieOptions } from '../middleware/authenticate.js';
import { env, isDemoModeEnabled } from '../config/env.js';
import * as authService from '../services/authService.js';

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/'
  });
}

export async function login(req, res) {
  const { email, password } = req.validated.body;
  const result = await authService.login({
    email,
    password,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.cookie(SESSION_COOKIE_NAME, result.token, getSessionCookieOptions());
  res.status(200).json({ user: result.user });
}

export async function demoStatus(_req, res) {
  res.status(200).json({ demoMode: isDemoModeEnabled() });
}

export async function demoLogin(req, res) {
  const { role } = req.validated.body;
  const result = await authService.demoLogin({
    role,
    ipAddress: req.ip,
    userAgent: req.get('user-agent')
  });

  res.cookie(SESSION_COOKIE_NAME, result.token, getSessionCookieOptions());
  res.status(200).json({ user: result.user, demoMode: true });
}

export async function logout(req, res) {
  await authService.logout({
    userId: req.user.id,
    sessionId: req.sessionId,
    ipAddress: req.ip
  });

  clearSessionCookie(res);
  res.status(200).json({ message: 'Logged out successfully' });
}

export async function logoutAll(req, res) {
  const result = await authService.logoutAll({
    userId: req.user.id,
    ipAddress: req.ip
  });

  clearSessionCookie(res);
  res.status(200).json({
    message: 'Logged out from all active sessions',
    revokedCount: result.revokedCount
  });
}

export async function me(req, res) {
  res.status(200).json({ user: req.user });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.validated.body;
  const result = await authService.changePassword({
    userId: req.user.id,
    currentSessionId: req.sessionId,
    currentPassword,
    newPassword,
    ipAddress: req.ip
  });

  res.status(200).json({
    message: 'Password updated successfully',
    revokedOtherSessions: result.revokedOtherSessions
  });
}
