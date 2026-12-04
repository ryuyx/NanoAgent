"use strict";
module.exports = {
  apps: [
    {
      name: "nano-agent",
      script: "bash",
      args: "-c 'pnpm start'",
      env: {
        PORT: 8888,
      },
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
    },
  ],
};
