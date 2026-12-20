import { ChatStory } from "./ChatStory";
import { ExplainerReel } from "./ExplainerReel";
import { GlitchNews } from "./GlitchNews";
import { SiteTour } from "./SiteTour";
import { Duo } from "./Duo";
import { AgentPov } from "./AgentPov";

export const RemotionRoot: React.FC = () => (
  <>
    <ExplainerReel />
    <ChatStory />
    <GlitchNews />
    <SiteTour />
    <Duo />
    <AgentPov />
  </>
);
