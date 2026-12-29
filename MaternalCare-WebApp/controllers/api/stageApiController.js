/** Stage API Controller — moving to the next stage, and being asked about it (models/stageModel.js). */
const stageModel = require('../../models/stageModel');
const { badRequest } = require('../respond');

exports.check = async (req, res, next) => {
  try { res.json({ data: await stageModel.check(req.user.id) }); } catch (err) { next(err); }
};

exports.change = async (req, res) => {
  try { res.json({ data: await stageModel.change(req.user.id, req.body) }); } catch (err) { badRequest(res, err); }
};

exports.later = async (req, res) => {
  try { res.json({ data: await stageModel.later(req.user.id, { never: req.body?.never === true }) }); } catch (err) { badRequest(res, err); }
};

exports.undo = async (req, res) => {
  try { res.json({ data: await stageModel.undo(req.user.id) }); } catch (err) { badRequest(res, err); }
};
