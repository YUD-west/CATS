import * as dashboardService from '../services/dashboardService.js';

export async function getSummary(req, res) {
  const summary = await dashboardService.getDashboardSummary(req.user);
  res.status(200).json(summary);
}
