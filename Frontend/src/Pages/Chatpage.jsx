import { Box } from "@chakra-ui/layout";
import { useState } from "react";
import { Redirect } from "react-router-dom";
import Chatbox from "../components/Chatbox";
import MyChats from "../components/MyChats";
import SideDrawer from "../components/miscellaneous/SideDrawer";
import { useChatState } from "../Context/ChatProvider";

const Chatpage = () => {
  const [fetchAgain, setFetchAgain] = useState(false);
  const { user } = useChatState();

  if (!user) return <Redirect to="/" />;

  return (
    // Keyed by session, so a new identity remounts the chat views and any
    // request still pending from the previous session is discarded.
    <div key={user.token} style={{ width: "100%" }}>
      <SideDrawer />
      <Box d="flex" justifyContent="space-between" w="100%" h="91.5vh" p="10px">
        <MyChats fetchAgain={fetchAgain} />
        <Chatbox fetchAgain={fetchAgain} setFetchAgain={setFetchAgain} />
      </Box>
    </div>
  );
};

export default Chatpage;
