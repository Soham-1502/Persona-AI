import BenefitsGrid from '@/app/components/landing/sections/benefits-grid';
import FaqAccordion from '@/app/components/landing/sections/faq-accordion';
import HeroSection from '@/app/components/landing/sections/hero-section';
import ToolsTab from '@/app/components/landing/sections/tools-tab';
import { CoreFeatures } from '@/app/components/landing/sections/core-features';
import AboutSection from '@/app/components/landing/sections/about-section';
import RedirectLoggedIn from '@/app/components/landing/RedirectLoggedIn';

export default function Home() {
  return (
    <RedirectLoggedIn>
      <HeroSection />
      <CoreFeatures />
      <ToolsTab />
      <BenefitsGrid />
      <AboutSection />
      <FaqAccordion />
    </RedirectLoggedIn>
  );
}
