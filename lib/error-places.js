// Every page, as its pattern. A page address from a browser is only kept in this form, so that no
// real ID, name or anything typed into an address is stored. A test compares this list with app/.
export const PAGES = [
  "/",
  "/confidence-coach",
  "/contact",
  "/dashboard",
  "/forgot-password",
  "/inquizzo",
  "/inquizzo/Home",
  "/inquizzo/Quiz",
  "/inquizzo/QuizDomainSelection",
  "/inquizzo/RandomQuiz",
  "/login",
  "/micro-learning",
  "/micro-learning/articulation-results",
  "/micro-learning/articulation-round",
  "/micro-learning/categories",
  "/micro-learning/category/[slug]",
  "/micro-learning/playlist/[playlistId]",
  "/micro-learning/quiz",
  "/micro-learning/video/[videoId]",
  "/onboarding",
  "/privacy",
  "/reset-password",
  "/signup",
  "/social-mentor",
  "/terms",
  "/u/[username]",
];

const matchers = PAGES.map((page) => [page, new RegExp(`^${page.replace(/\[\w+\]/g, "[^/]+")}/?$`)]);

export const pageOf = (path) => matchers.find(([, matcher]) => matcher.test(path))?.[0] ?? "another page";
