import { Response } from 'express';
import { StatusCodes } from 'http-status-codes';

export type TMeta = {
  page: number;
  limit: number;
  total: number;
};

type TSendResponseInput<T> = {
  status?: number;
  success?: boolean;
  message?: string;
  data: T;
  meta?: TMeta | null;
};

/** The JSON shape every successful API response has. */
export type TApiResponse<T> = {
  success: boolean;
  status: number;
  message: string;
  data: T;
  meta: TMeta | null;
};

export const sendResponse = <T>(res: Response, input: TSendResponseInput<T>) => {
  const status = input.status ?? StatusCodes.OK;
  const isEmpty =
    input.data === null || (Array.isArray(input.data) && input.data.length === 0);

  const body: TApiResponse<T> = {
    // `success` follows the status code unless the caller says otherwise.
    success: input.success ?? status < 400,
    status,
    message: isEmpty
      ? 'Data not Found'
      : input.message || 'Your operation is successful',
    data: input.data,
    meta: input.meta ?? null,
  };

  return res.status(status).json(body);
};
