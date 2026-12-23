const { createServer } = require('./src/http');

const port = Number(process.env.PORT || 3000);
createServer().listen(port, '127.0.0.1', () => {
  console.log(`Practice lab: http://127.0.0.1:${port}`);
});
