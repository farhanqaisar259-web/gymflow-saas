# GymFlow client

The Vite client uses the same-origin `/api/v1` base by default. During local development, `vite.config.js` proxies `/api` to `http://127.0.0.1:5000`. Set `VITE_API_URL` only when deploying the API at a different origin and configure the API's `CLIENT_ORIGIN` consistently.

There is no signup or invitation UI. Administrators create staff accounts in **Users** and manage organization roles and feature permissions in **Roles**.

```powershell
npm install
npm run dev
npm test
npm run lint
npm run build
```
