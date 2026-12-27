import { Flame, MessageCircle, Target } from "lucide-react";
import { PillSubheading } from "../ui/PillSubheading";

const STEPS = [
  { icon: Target, title: "Tell Pip your goal", text: "Five quick questions set your plan, daily pace and coaching style." },
  { icon: MessageCircle, title: "Practise and get feedback", text: "Speak, chat or answer. You see what went well and what to try next." },
  { icon: Flame, title: "Keep your streak", text: "Earn XP toward a daily goal. A streak freeze covers the odd missed day." },
];

export default function HowItWorks() {
  return (
    <section id="how" className="bg-background py-20">
      <div className="wrapper">
        <div className="mx-auto mb-12 max-w-2xl text-center">
          <PillSubheading text="How it works" />
          <h2 className="text-3xl font-bold text-foreground md:text-title-lg">Know what to do every day</h2>
        </div>
        <ol className="mx-auto grid max-w-5xl gap-6 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-3xl border border-border bg-card p-8">
              <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Icon className="size-6" />
              </span>
              <h3 className="mb-2 text-xl font-bold text-foreground">{i + 1}. {title}</h3>
              <p className="text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
