import {apiRequest} from "../../api/client.js";
export const listEmployees=(o,q={})=>apiRequest(`/hr/employees?${new URLSearchParams(q)}`,{organizationId:o});
export const updateEmployee=(o,id,data)=>apiRequest(`/hr/employees/${id}`,{method:"PUT",organizationId:o,body:data});
export const listCatalog=(o,k)=>apiRequest(`/hr/catalog/${k}`,{organizationId:o});
export const createCatalog=(o,k,data)=>apiRequest(`/hr/catalog/${k}`,{method:"POST",organizationId:o,body:data});
export const employeeCheckIn=(o,id,data)=>apiRequest(`/hr/employees/${id}/attendance/check-in`,{method:"POST",organizationId:o,body:data});
export const submitLeave=(o,id,data)=>apiRequest(`/hr/employees/${id}/leave`,{method:"POST",organizationId:o,body:data});
export const calculatePayroll=(o,id,data)=>apiRequest(`/hr/employees/${id}/payroll`,{method:"POST",organizationId:o,body:data});
