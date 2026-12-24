import { AuthTicket } from "@/components/AuthTicket";
import type { SearchParams } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return <AuthTicket params={await searchParams} />;
}
