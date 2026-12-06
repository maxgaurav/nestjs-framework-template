// pm2 process file: `npm run build`, then `pm2 start ecosystem.config.cjs --env production`.
// Deploy with `npm run build && pm2 reload ecosystem.config.cjs --env production`: workers are
// replaced one at a time. Each new worker boots from the fresh dist/ and gets traffic once it sends
// 'ready' (after app.listen); only then is the old one sent SIGINT, finishes its in-flight requests
// (Nest shutdown hooks + HttpDrainService) and exits. `pm2 restart` kills all workers at once: use reload.
// .cjs because package.json is "type": "module" and pm2 loads this file with require().
module.exports = {
  apps: [
    {
      name: 'nestjs-app',
      script: 'dist/main.js',
      node_args: '--enable-source-maps',
      exec_mode: 'cluster',
      // pm2 is the cluster manager: keep the app's own cluster (CLUSTER_ENABLE) off under pm2
      instances: 1,
      // Wait for process.send('ready') before routing traffic and stopping the old worker
      wait_ready: true,
      // Boot budget (config, DB, keys) before pm2 gives up on a new worker; the old one keeps serving
      listen_timeout: 15000,
      // Longest a stopping worker may take to finish in-flight requests before pm2 sends SIGKILL.
      // A worker exits as soon as its last response is sent, so this is only an upper bound
      kill_timeout: 30000,
      // Restart a crashing worker with backoff instead of looping
      exp_backoff_restart_delay: 100,
      max_memory_restart: '1G',
      merge_logs: true,
      time: true,
      env: {
        NODE_ENV: 'development',
        CLUSTER_ENABLE: 'false',
      },
      env_production: {
        NODE_ENV: 'production',
        CLUSTER_ENABLE: 'false',
      },
    },
  ],
};
