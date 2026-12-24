import express from 'express';
const router = express.Router();
import { addMenu, getAllRecipes, updateMenu, deleteMenu } from '../../controller/menuController.js';
import verifyRoles from '../../middleware/verifyRoles.js';
import verifyJWT from '../../middleware/verifyJWT.js';

router.route('/')
.get(getAllRecipes)
.post(verifyJWT, verifyRoles('employee'), addMenu)

router.route('/:id')
.put(verifyJWT, verifyRoles('employee'), updateMenu)
.delete(verifyJWT, verifyRoles('employee'), deleteMenu)


export default router;