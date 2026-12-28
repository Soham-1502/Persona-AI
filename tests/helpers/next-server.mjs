// next/server, with after() kept here: the tests call routes without Next, which would refuse it
export { NextResponse } from "next/server.js";
export const background = [];
export const after = (work) => background.push(Promise.resolve().then(work));
