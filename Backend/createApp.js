const express = require("express");
const cors = require("cors");
const swaggerUi = require("swagger-ui-express");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const swaggerDocument = require("./swagger.json");
const config = require("./config");
const userRoutes = require("./Routes/users");
const chatRoutes = require("./Routes/chats");
const messageRoutes = require("./Routes/messages");
const callRoutes = require("./Routes/calls");
const UserController = require("./Controllers/UserController");
const requireAdmin = require("./Middleware/require-admin");
const { authLimiter } = require("./Middleware/rate-limit");

// Origins allowed to call the API from a browser. Empty list = any origin.
function corsOrigin() {
  const origins = config.corsOrigins;
  return origins.length ? origins : "*";
}

function createApp({ logRequests = true } = {}) {
  const app = express();

  app.set("trust proxy", config.trustProxy);
  app.set("view engine", "ejs");
  app.set("views", `${__dirname}/Views`);

  app.use(cookieParser());
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
  if (logRequests) app.use(morgan("dev"));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cors({ origin: corsOrigin() }));

  // Rate-limit credential endpoints (POST only; the admin login page itself
  // is not limited).
  const limiter = authLimiter();
  const limitPosts = (req, res, next) => (req.method === "POST" ? limiter(req, res, next) : next());
  app.use(["/users/login", "/users/register", "/adminlogin"], limitPosts);

  app.use("/users", userRoutes);
  app.use("/chats", chatRoutes);
  app.use("/messages", messageRoutes);
  app.use("/calls", callRoutes);

  app.get("/adminlogin", UserController.adminloginpage);
  app.post("/adminlogin", UserController.adminlogin);
  app.get("/adminlogout", UserController.adminlogout);
  app.get("/userlist", requireAdmin, UserController.listusers);
  app.post("/blockuser", requireAdmin, UserController.blockuser);

  app.use(function (req, res, next) {
    const error = new Error("Not found");
    error.status = 404;
    next(error);
  });

  // Express recognises error middleware by its four arguments.
  app.use(function (error, req, res, _next) {
    const status = error.status || error.statusCode || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({
      error: { message: status >= 500 ? "Something went wrong" : error.message },
    });
  });

  return app;
}

module.exports = { createApp, corsOrigin };
