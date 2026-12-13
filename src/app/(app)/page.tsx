import { AstroMoment } from "@/ui/astro/AstroMoment";
import { text } from "@/ui/text";

// Shell placeholder. The real home screen belongs to a later requirement.
export default function HomePage() {
  return (
    <>
      <h1>{text.appName}</h1>
      <AstroMoment message={text.homePlaceholder} />
    </>
  );
}
