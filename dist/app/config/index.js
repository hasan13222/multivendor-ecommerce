"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config({ path: path_1.default.join((process.cwd(), ".env")) });
exports.default = {
    port: process.env.PORT,
    database_url: process.env.DATABASE_URL,
    direct_url: process.env.DIRECT_URL,
    bcrypt_salt_rounds: process.env.SALT,
    node_env: process.env.NODE_ENV,
    access_token_secret: process.env.ACCESS_TOKEN_SECRET_KEY,
    refresh_token_secret: process.env.REFRESH_TOKEN_SECRET_KEY,
    access_token_expires_in: process.env.ACCESS_TOKEN_EXPIRY_TIME,
    refresh_token_expires_in: process.env.REFRESH_TOKEN_EXPIRY_TIME,
    stripe_secret: process.env.STRIPE_SECRET_KEY,
    smtp_password: process.env.SMTP_PASSWORD,
};
