import { CtaSection } from "@/components/landing/cta";
import { CurriculumSection } from "@/components/landing/curriculum";
import { FeaturesSection } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { MathShowcase } from "@/components/landing/math-showcase";
import { PricingSection } from "@/components/landing/pricing";

export default function HomePage() {
  return (
    <>
      <Hero />
      <CurriculumSection />
      <FeaturesSection />
      <MathShowcase />
      <HowItWorks />
      <PricingSection />
      <CtaSection />
    </>
  );
}
