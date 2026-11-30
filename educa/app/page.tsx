import Campus from "./campus";
import { currentMember } from "../lib/auth";
import { redirect } from "next/navigation";
export const dynamic='force-dynamic';
export default async function Home() {
  const member=await currentMember();
  if(!member)redirect('/login');
  if(member.must_change_password)redirect('/login?change=1');
  return <Campus />;
}
