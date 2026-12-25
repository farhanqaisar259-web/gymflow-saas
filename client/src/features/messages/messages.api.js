import { apiRequest } from "../../api/client.js";
export const listMessagePeople=(organizationId,search="")=>apiRequest(`/messages/people?search=${encodeURIComponent(search)}`,{organizationId});
export const listThreads=(organizationId)=>apiRequest("/messages/threads",{organizationId});
export const createThread=(organizationId,data)=>apiRequest("/messages/threads",{organizationId,method:"POST",body:data});
export const getThread=(organizationId,id)=>apiRequest(`/messages/threads/${id}`,{organizationId});
export const sendMessage=(organizationId,id,message)=>apiRequest(`/messages/threads/${id}/messages`,{organizationId,method:"POST",body:{message}});
export const markThreadRead=(organizationId,id)=>apiRequest(`/messages/threads/${id}/read`,{organizationId,method:"POST"});
