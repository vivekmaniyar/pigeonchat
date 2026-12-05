import { Button } from "@chakra-ui/button";
import { FormControl, FormLabel } from "@chakra-ui/form-control";
import { Input, InputGroup, InputRightElement } from "@chakra-ui/input";
import { VStack } from "@chakra-ui/layout";
import { useState } from "react";
import { api, errorMessage } from "../../config/api";
import { useChatState } from "../../Context/ChatProvider";
import { useToast } from "@chakra-ui/react";
import { useHistory } from "react-router-dom";

const Login = () => {
  const [show, setShow] = useState(false);
  const handleClick = () => setShow(!show);
  const toast = useToast();
  const [username, setusername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const history = useHistory();
  const { setUser } = useChatState();

  const submitHandler = async () => {
    if (!username || !password) {
      toast({
        title: "Please Fill all the Feilds",
        status: "warning",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    }

    let data;
    setLoading(true);
    try {
      ({ data } = await api.post("/users/login", { username, password }));
    } catch (error) {
      toast({
        title: "Error Occured!",
        description: errorMessage(error),
        status: "error",
        duration: 5000,
        isClosable: true,
        position: "bottom",
      });
      return;
    } finally {
      setLoading(false);
    }

    toast({
      title: "Login Successful",
      status: "success",
      duration: 5000,
      isClosable: true,
      position: "bottom",
    });
    // Navigating unmounts this form, so it comes after its last state update.
    setUser(data);
    history.push("/chats");
  };

  return (
    <VStack spacing="10px">
      <FormControl id="username" isRequired>
        <FormLabel>username</FormLabel>
        <Input
          value={username}
          type="username"
          placeholder="Enter Your username"
          onChange={(e) => setusername(e.target.value)}
        />
      </FormControl>
      <FormControl id="password" isRequired>
        <FormLabel>Password</FormLabel>
        <InputGroup size="md">
          <Input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type={show ? "text" : "password"}
            placeholder="Enter password"
          />
          <InputRightElement width="4.5rem">
            <Button h="1.75rem" size="sm" onClick={handleClick}>
              {show ? "Hide" : "Show"}
            </Button>
          </InputRightElement>
        </InputGroup>
      </FormControl>
      <Button
        colorScheme="blue"
        width="100%"
        style={{ marginTop: 15 }}
        onClick={submitHandler}
        isLoading={loading}
      >
        Login
      </Button>
    </VStack>
  );
};

export default Login;
