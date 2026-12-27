"use client";

import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import {
  Mic,
  Users,
  GraduationCap,
  Brain
} from "lucide-react";

const moduleIcons = {
  "Confidence Coach": Mic,
  "Social Mentor": Users,
  "Micro-Learning": GraduationCap,
  "InQuizzo": Brain,
};

export default function ModuleProgressRow({ submodule, parentModule }) {
  const Icon = moduleIcons[parentModule.name];

  const isStatRow = submodule.id === 'accuracy' || submodule.id === 'questions' || submodule.id === 'score';

  const isPending = !isStatRow && submodule.progress === 0;
  const isCompleted = !isStatRow && submodule.progress >= 100;

  let status = "In Progress";
  if (isStatRow) status = "View Stats";
  else if (submodule.type === 'review') status = "Completed";
  else if (isCompleted) status = "Completed";
  else if (isPending) status = "Pending";

  let actionText = "Continue";
  if (isStatRow) actionText = "View Details";
  else if (submodule.type === 'review') actionText = "Review";
  else if (isCompleted) actionText = "Review";
  else if (isPending) actionText = "Start";

  const handleAction = () => {
    if (submodule.isVirtual) {
      if (submodule.type === 'continue') {
        if (submodule.moduleId === 'microlearning' || submodule.moduleId === 'microLearning') {
          // Route to the exact stage the user left at
          const stage = submodule.stage;
          if (stage === 'articulation') {
            window.location.href = '/micro-learning/articulation-round?sessionId=' + submodule.sessionId;
          } else if (stage === 'quiz') {
            window.location.href = '/micro-learning/quiz?sessionId=' + submodule.sessionId;
          } else if (stage === 'video' && submodule.videoId) {
            const listParam = submodule.playlistId ? `&list=${submodule.playlistId}` : '';
            window.location.href = `/micro-learning/video/${submodule.videoId}?sessionId=${submodule.sessionId}${listParam}`;
          } else {
            // Fallback — go to video if we have one, else categories
            window.location.href = submodule.videoId
              ? `/micro-learning/video/${submodule.videoId}?sessionId=${submodule.sessionId}`
              : '/micro-learning/categories';
          }
          return;
        }

        const route = submodule.isRandom
          ? '/inquizzo/RandomQuiz?resume=true&sessionId=' + submodule.sessionId
          : '/inquizzo/QuizDomainSelection?resume=true&sessionId=' + submodule.sessionId;
        window.location.href = route;
      } else if (submodule.type === 'review') {
        if (submodule.moduleId === 'microlearning' || submodule.moduleId === 'microLearning') {
          window.location.href = '/micro-learning/articulation-results?sessionId=' + submodule.sessionId;
          return;
        }

        if (submodule.moduleId === 'confidenceCoach') {
          window.location.href = '/confidence-coach?sessionId=' + encodeURIComponent(submodule.sessionId);
          return;
        }

        const route = submodule.name.toLowerCase().includes('random')
          ? '/inquizzo/RandomQuiz?review=' + submodule.sessionId
          : '/inquizzo/QuizDomainSelection?review=' + submodule.sessionId;
        window.location.href = route;
      }
      return;
    }

    // Default actions for non-virtual rows
    if (parentModule.id === 'inquizzo') {
      if (submodule.id === 'accuracy' || submodule.id === 'questions' || submodule.id === 'sessions') {
        window.location.href = '/inquizzo';
      }
    }
    
    if (parentModule.id === 'confidencecoach') {
      if (submodule.sessionId) {
        window.location.href = `/confidence-coach?sessionId=${submodule.sessionId}`;
      } else {
        window.location.href = '/confidence-coach';
      }
    }
  };

  return (
    <div
      className="flex flex-col md:flex-row md:items-center md:justify-between border-2 border-muted rounded-lg px-4 py-3 gap-2 md:gap-0 md:py-4 hover:bg-muted/40 hover:shadow-md hover:shadow-black/20 transition-all duration-200 hover:border-ring cursor-pointer"
      onClick={handleAction}
    >

      {/* LEFT AREA: ICON + TITLES */}
      <div className="flex items-center gap-3 md:flex-col md:items-start md:gap-1 md:w-[220px]">
        <div className="flex items-center gap-3">
          <Icon className="w-6 h-6 text-muted-foreground shrink-0" />
          <p className="font-medium text-sm truncate">{submodule.name}</p>
        </div>
        <span className="text-xs text-muted-foreground md:pl-9 hidden md:block">
          {parentModule.name}
        </span>
        {/* parent module name shown inline on mobile */}
        <span className="text-xs text-muted-foreground md:hidden">
          {parentModule.name}
        </span>
      </div>

      {/* CENTER: PROGRESS + % */}
      <div className="flex flex-row items-center gap-2 md:w-[200px]">
        <Progress value={submodule.progress} aria-label={`${submodule.name} progress`} className="h-2 rounded-full flex-1" />
        <span className="text-xs text-muted-foreground shrink-0">
          {submodule.displayLabel || `${submodule.progress}%`}
        </span>
      </div>

      {/* BOTTOM on mobile / right on desktop: BADGE + BUTTON */}
      <div className="flex items-center justify-between md:flex-none md:justify-end gap-4 md:w-[240px]">
        <div className="flex justify-start md:w-[100px]">
          <Badge
            variant={isCompleted ? "default" : isPending ? "outline" : "secondary"}
            className="w-fit whitespace-nowrap"
          >
            {status}
          </Badge>
        </div>
        <div className="flex justify-end md:w-[120px]">
          {/* The row can be clicked with a mouse; this is its button for the keyboard */}
          <Button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleAction(); }}
            aria-label={`${actionText}: ${submodule.name}`}
            variant={isCompleted ? "outline" : "default"}
            className="w-full md:w-auto"
          >
            {actionText}
          </Button>
        </div>
      </div>
    </div>
  );
}
