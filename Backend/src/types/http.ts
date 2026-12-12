export type ApiSuccess<T> = {
  data: T;
};

export type ApiPage<T> = ApiSuccess<T[]> & {
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

export type ApiError = {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
};
