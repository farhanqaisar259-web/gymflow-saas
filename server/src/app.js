const express = require("express");
const cors = require("cors");
const config = require("./config/env");
const requestContext = require("./middleware/request-context");
const requestLogger = require("./middleware/request-logger");
const securityHeaders = require("./middleware/security-headers");
const notFound = require("./middleware/not-found");
const errorHandler = require("./middleware/error-handler");
const authRoutes = require("./modules/auth/auth.routes");
const productRoutes = require("./modules/products/products.routes");
const userRoutes = require("./modules/users/users.routes");
const roleRoutes = require("./modules/roles/roles.routes");
const dashboardRoutes = require("./modules/dashboard/dashboard.routes");
const memberRoutes = require("./modules/members/members.routes");
const planRoutes = require("./modules/membership-plans/plans.routes");
const subscriptionRoutes = require("./modules/subscriptions/subscriptions.routes");
const attendanceRoutes = require("./modules/attendance/attendance.routes");
const admissionRoutes = require("./modules/admissions/admissions.routes");
const accountingRoutes = require("./modules/accounting/accounting.routes");
const hrRoutes = require("./modules/hr/hr.routes");
const gameRoutes = require("./modules/games/games.routes");
const aiRoutes = require("./modules/ai/ai.routes");
const peopleRoutes = require("./modules/people/people.routes");
const employeeRoutes = require("./modules/people/employees.routes");
const customerRoutes = require("./modules/people/customers.routes");
const vendorRoutes = require("./modules/people/vendors.routes");
const trainerRoutes = require("./modules/trainers/trainers.routes");
const commerceRoutes = require("./modules/commerce/commerce.routes");
const fileRoutes = require("./modules/files/files.routes");
const reportRoutes = require("./modules/reports/reports.routes");
const messageRoutes = require("./modules/messages/messages.routes");
const settingsRoutes = require("./modules/settings/settings.routes");
const saasRoutes = require("./modules/saas/saas.routes");
const superAdminRoutes = require("./modules/super-admin/superAdmin.routes");
const { sendData } = require("./shared/responses");
const { AppError } = require("./shared/errors");
const pool = require("./db/pool");
const { AI_JSON_LIMIT } = require("./modules/ai/ai.images");

function createApp() {
  const app = express();
  const parseAiJson = express.json({ limit: AI_JSON_LIMIT });
  app.disable("x-powered-by");
  if (config.trustProxyHops) app.set("trust proxy", config.trustProxyHops);
  app.use(requestContext);
  app.use(securityHeaders);
  app.use(requestLogger);
  app.use(
    cors({
      origin(origin, callback) {
        callback(null, !origin || origin === config.clientOrigin ? config.clientOrigin : false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token", "X-Organization-Id", "X-Request-Id",
        "Idempotency-Key"],
    })
  );
  app.use("/api/v1/ai", (req, res, next) => {
    parseAiJson(req, res, (error) => {
      if (error?.type === "entity.too.large") {
        return next(new AppError({
          status: 413,
          code: "PAYLOAD_TOO_LARGE",
          message: "The AI request is too large.",
        }));
      }
      return error ? next(error) : aiRoutes(req, res, next);
    });
  });
  app.use("/api/v1/files", express.json({ limit: "7mb" }), fileRoutes);
  app.post("/api/v1/saas/webhook", express.raw({ type: "application/json", limit: "100kb" }), saasRoutes.webhook);
  app.use(express.json({ limit: "100kb" }));

  app.get("/", (_req, res) => sendData(res, { message: "Node.js server is running!" }));
  app.get("/api/v1/health", async (_req, res, next) => {
    try {
      await pool.query("SELECT 1");
      return sendData(res, { status: "ok" });
    } catch {
      return next(new AppError({
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "The service is temporarily unavailable.",
      }));
    }
  });
  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/dashboard", dashboardRoutes);
  app.use("/api/v1/membership-plans", planRoutes);
  app.use("/api/v1/members/:memberId/subscriptions", subscriptionRoutes);
  app.use("/api/v1/attendance", attendanceRoutes);
  app.use("/api/v1/admissions", admissionRoutes);
  app.use("/api/v1/accounting", accountingRoutes);
  app.use("/api/v1/hr", hrRoutes);
  app.use("/api/v1/games", gameRoutes);
  app.use("/api/v1/members", memberRoutes);
  app.use("/api/v1/products", productRoutes);
  app.use("/api/v1/users", userRoutes);
  app.use("/api/v1/roles", roleRoutes);
  app.use("/api/v1/people", peopleRoutes);
  app.use("/api/v1/employees", employeeRoutes);
  app.use("/api/v1/retail-customers", customerRoutes);
  app.use("/api/v1/vendors", vendorRoutes);
  app.use("/api/v1/trainers", trainerRoutes);
  app.use("/api/v1/commerce", commerceRoutes);
  app.use("/api/v1/reports", reportRoutes);
  app.use("/api/v1/messages", messageRoutes);
  app.use("/api/v1/settings", settingsRoutes);
  app.use("/api/v1/saas", saasRoutes);
  app.use("/api/v1/super-admin", superAdminRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
