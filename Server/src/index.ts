import dotenv from "dotenv";
import { createServer, parseCorsOrigins } from "./server.js";

dotenv.config();

const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const { httpServer } = createServer({ corsOrigins });

httpServer.listen(process.env.PORT || 8000, () => {
  console.log(`Listening on ${process.env.PORT ? process.env.PORT : "8000"}`);
});
