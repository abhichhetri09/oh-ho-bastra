import type { Metadata } from "next";
import { NewProduct } from "@/modules/admin/components/new-product";

export const metadata: Metadata = { title: "New product" };

export default function NewProductPage() {
  return <NewProduct />;
}
