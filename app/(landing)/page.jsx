import FaqAccordion from '@/app/components/landing/sections/faq-accordion';
import HeroSection from '@/app/components/landing/sections/hero-section';
import TryIt from '@/app/components/landing/sections/try-it';
import HowItWorks from '@/app/components/landing/sections/how-it-works';
import ToolsTab from '@/app/components/landing/sections/tools-tab';
import PricingSection from '@/app/components/landing/sections/pricing';
import AboutSection from '@/app/components/landing/sections/about-section';
import RedirectLoggedIn from '@/app/components/landing/RedirectLoggedIn';

export default function Home() {
  return (
    <RedirectLoggedIn>
      <HeroSection />
      <TryIt />
      <HowItWorks />
      <ToolsTab />
      <PricingSection />
      <AboutSection />
      <FaqAccordion />
    </RedirectLoggedIn>
  );
}
