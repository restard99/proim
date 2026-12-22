import { redirect } from "next/navigation";
import { HomeDashboard } from "@/components/home/HomeDashboard";
import { getHomeData } from "@/lib/home/home-data";

export default async function HomePage() {
  const data = await getHomeData();
  if (!data) redirect("/login");
  return <HomeDashboard data={data} />;
}
