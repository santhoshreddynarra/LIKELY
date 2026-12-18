import type { NextFunction, Request, Response } from "express";
import type { AnyZodObject, ZodTypeAny, z } from "zod";
import { ValidationError } from "../utils/appError";

export interface ValidationSchemas<
  TBody extends ZodTypeAny = ZodTypeAny,
  TQuery extends AnyZodObject = AnyZodObject,
  TParams extends AnyZodObject = AnyZodObject
> {
  body?: TBody;
  query?: TQuery;
  params?: TParams;
}

export interface ValidatedData<
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown
> {
  body: TBody;
  query: TQuery;
  params: TParams;
}

export function getValidated<
  TBody = unknown,
  TQuery = unknown,
  TParams = unknown
>(res: Response): ValidatedData<TBody, TQuery, TParams> {
  return (res.locals.validated ?? {
    body: undefined,
    query: undefined,
    params: undefined
  }) as ValidatedData<TBody, TQuery, TParams>;
}

export function validateRequest<
  TBody extends ZodTypeAny = ZodTypeAny,
  TQuery extends AnyZodObject = AnyZodObject,
  TParams extends AnyZodObject = AnyZodObject
>(schemas: ValidationSchemas<TBody, TQuery, TParams>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const issues: Array<{
      location: "body" | "query" | "params";
      path: string;
      message: string;
    }> = [];

    const validated: ValidatedData<
      z.infer<TBody> | undefined,
      z.infer<TQuery> | undefined,
      z.infer<TParams> | undefined
    > = {
      body: undefined,
      query: undefined,
      params: undefined
    };

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "body",
            path: issue.path.join(".") || "body",
            message: issue.message
          });
        }
      } else {
        validated.body = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "query",
            path: issue.path.join(".") || "query",
            message: issue.message
          });
        }
      } else {
        validated.query = result.data;
      }
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          issues.push({
            location: "params",
            path: issue.path.join(".") || "params",
            message: issue.message
          });
        }
      } else {
        validated.params = result.data;
      }
    }

    if (issues.length > 0) {
      next(new ValidationError("Request validation failed", issues));
      return;
    }

    res.locals.validated = validated;
    next();
  };
}
