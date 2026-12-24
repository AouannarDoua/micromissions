import { AuthTicket } from "@/components/AuthTicket";
import type { SearchParams } from "@/components/ui";

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  return <AuthTicket initialSignup params={await searchParams} />;
}
