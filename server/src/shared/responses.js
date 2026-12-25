function sendData(res, data, status = 200, meta = {}) {
  return res.status(status).json({
    data,
    meta: { ...meta, requestId: res.locals.requestId },
  });
}

module.exports = { sendData };
