export type AdminIdentity = {
  id: string;
  name: string;
  email: string;
};

export type AdminLocals = { admin: AdminIdentity };
