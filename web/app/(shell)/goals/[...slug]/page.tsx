import { redirect } from "next/navigation";

// Every roadmap lives on the one Goals page, so there is nothing at
// /goals/<anything>. A guessed or bookmarked path such as /goals/mathematics
// lands on the page it was reaching for instead of a 404.
export default function GoalsSubpath() {
  redirect("/goals");
}
