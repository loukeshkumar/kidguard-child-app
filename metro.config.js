const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Fix: Disable multipart bundle responses that cause ProtocolException on Android emulator
// Metro sends Transfer-Encoding: chunked + Content-Type: multipart/mixed which
// React Native's MultipartStreamReader cannot parse correctly.
config.server = {
  ...config.server,
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      if (req.url && req.url.includes('.bundle')) {
        // Buffer the entire bundle response so Node sends Content-Length
        // instead of Transfer-Encoding: chunked
        const chunks = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);

        res.write = (chunk, encoding, cb) => {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
          if (cb) cb();
          return true;
        };

        res.end = (chunk, encoding, cb) => {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
          const body = Buffer.concat(chunks);
          res.removeHeader('Transfer-Encoding');
          res.setHeader('Content-Length', body.length);
          origEnd(body, encoding, cb);
        };
      }
      return middleware(req, res, next);
    };
  },
};

module.exports = config;
