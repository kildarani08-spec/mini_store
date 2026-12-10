import { Request, Response } from "express";
import * as adminCustomerService from "../services/adminCustomerService";
import { customerIdSchema, listCustomersSchema } from "../validators/adminCustomerSchemas";

function serverError(res: Response, error: any) {
  console.log(error);
  res.status(500).json({ message: "Something went wrong" });
}

// GET /admin/customers
export async function listCustomers(req: Request, res: Response) {
  const query = listCustomersSchema.safeParse(req.query);
  if (query.success === false) {
    res.status(400).json({ message: "Invalid filters" });
    return;
  }
  try {
    const result = await adminCustomerService.listCustomers(query.data);
    res.json(result);
  } catch (error) {
    serverError(res, error);
  }
}

// GET /admin/customers/:id
export async function getCustomer(req: Request, res: Response) {
  const id = customerIdSchema.safeParse(req.params.id);
  if (id.success === false) {
    res.status(400).json({ message: "Invalid customer id" });
    return;
  }
  try {
    const customer = await adminCustomerService.getCustomer(id.data);
    if (customer === null) {
      res.status(404).json({ message: "Customer not found" });
      return;
    }
    res.json(customer);
  } catch (error) {
    serverError(res, error);
  }
}