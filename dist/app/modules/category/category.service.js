"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.categoryServices = void 0;
const http_status_codes_1 = require("http-status-codes");
const prismaClient_1 = require("../../constants/prismaClient");
const AppError_1 = __importDefault(require("../../errors/AppError"));
// validateRequest doesn't strip unknown keys, so only known fields are passed to Prisma.
const createCategoryIntoDB = (payload) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield prismaClient_1.prisma.category.create({
        data: { name: payload.name, image: payload.image },
    });
    return result;
});
const updateCategoryIntoDB = (id, payload) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield prismaClient_1.prisma.category.update({
        where: { id },
        data: { name: payload.name, image: payload.image },
    });
    return result;
});
const deleteCategoryIntoDB = (id) => __awaiter(void 0, void 0, void 0, function* () {
    const category = yield prismaClient_1.prisma.category.findUnique({
        where: { id },
        include: { _count: { select: { Product: true } } },
    });
    if (!category) {
        throw new AppError_1.default(http_status_codes_1.StatusCodes.NOT_FOUND, "Category not found");
    }
    // Products require a category, so deleting one in use would hit Product_categoryId_fkey.
    const productCount = category._count.Product;
    if (productCount > 0) {
        throw new AppError_1.default(http_status_codes_1.StatusCodes.CONFLICT, `Cannot delete "${category.name}": ${productCount} product${productCount === 1 ? " still uses" : "s still use"} this category. Move or delete them first.`);
    }
    const result = yield prismaClient_1.prisma.category.delete({ where: { id } });
    return result;
});
const getAllCategoryFromDB = () => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield prismaClient_1.prisma.category.findMany();
    return result;
});
exports.categoryServices = {
    createCategoryIntoDB,
    updateCategoryIntoDB,
    deleteCategoryIntoDB,
    getAllCategoryFromDB,
};
