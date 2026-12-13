import * as categoryService from '../services/category.service.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

export const listCategories = asyncHandler(async (req, res) => {
  const includeInactive = req.user?.role === 'admin' && req.query.includeInactive === 'true';
  ApiResponse.ok(res, await categoryService.listCategories({ includeInactive }));
});

export const createCategory = asyncHandler(async (req, res) => {
  ApiResponse.created(res, await categoryService.createCategory(req.validated.body), 'Category created');
});

export const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.validated.params.id, req.validated.body);
  ApiResponse.ok(res, category, 'Category updated');
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const result = await categoryService.deleteCategory(req.validated.params.id);
  ApiResponse.ok(res, result, result.deleted ? 'Category deleted' : 'Category is in use and was deactivated');
});
