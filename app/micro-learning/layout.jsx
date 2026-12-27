import MicroLearningShell from './MicroLearningShell';

export const metadata = { title: { default: "Micro-Learning", template: "%s | PersonaAI" } };

export default function Layout({ children }) {
  return <MicroLearningShell>{children}</MicroLearningShell>;
}
