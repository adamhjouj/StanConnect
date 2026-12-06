import { invoke, options, project, run } from "./operator";

// Accounts set up before their owners first sign in with Instagram. Each applies when its handle links, or at once if
// it already has. Running this again replaces a setup that has not applied yet. Pass --apply to write.
const members = [{
  handle: "parth_jairam.exe",
  profile: {
    displayName: "Parth",
    bio: "Tech creator in Toronto. I make short videos about coding, AI and building things.",
    city: "Toronto",
    stage: "established",
    nicheTags: ["tech", "coding", "ai"],
    formatTags: ["short video"],
    strengthTags: ["storytelling", "editing"],
    needTags: ["collaborators"],
    // The look his Montage Pitches are cut in, unless he has picked one himself.
    montageStyle: "anime",
  },
  homeGroup: "nicktarmo",
  follows: ["chrispathway", "swerikcodes", "volkan.js", "chrisoh.zip"],
}];

run(async () => {
  if (!options().apply) {
    console.log(JSON.stringify({ project: project().ref, members, applied: false }, null, 2));
    return;
  }
  const results = [];
  for (const { handle, profile, homeGroup, follows } of members) {
    results.push(await invoke("sc_operator_provision_member",
      { p_handle: handle, p_profile: profile, p_home_group: homeGroup, p_follows: follows }));
  }
  console.log(JSON.stringify({ project: project().ref, results }, null, 2));
});
