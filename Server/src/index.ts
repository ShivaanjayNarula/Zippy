import dotenv from "dotenv";
import { createServer } from "./server.js";

dotenv.config();

const { httpServer } = createServer();

httpServer.listen(process.env.PORT || 8000, () => {
  console.log(`Listening on ${process.env.PORT ? process.env.PORT : "8000"}`);
});
