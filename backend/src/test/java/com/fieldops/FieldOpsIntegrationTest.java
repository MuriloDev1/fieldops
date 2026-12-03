package com.fieldops;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldops.domain.entity.Inspection;
import com.fieldops.domain.enums.InspectionStatus;
import com.fieldops.dto.auth.LoginRequestDTO;
import com.fieldops.dto.client.CreateClientDTO;
import com.fieldops.dto.equipment.CreateEquipmentDTO;
import com.fieldops.dto.inspection.CreateInspectionDTO;
import com.fieldops.dto.review.ReviewDecisionRequestDTO;
import com.fieldops.dto.site.CreateSiteDTO;
import com.fieldops.dto.sync.SyncPushRequestDTO;
import com.fieldops.dto.template.CreateTemplateDTO;
import com.fieldops.repository.EvidenceRepository;
import com.fieldops.repository.InspectionRepository;
import com.fieldops.repository.NonConformityRepository;
import com.fieldops.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local")
class FieldOpsIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private InspectionRepository inspectionRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private NonConformityRepository nonConformityRepository;

    @Autowired
    private EvidenceRepository evidenceRepository;

    private String loginAs(String email, String password) throws Exception {
        LoginRequestDTO req = new LoginRequestDTO(email, password);
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("accessToken").asText();
    }

    @Test
    @DisplayName("Teste 03 & AC-AUTH: Login válido retorna JWT (Supervisor/Admin/Técnico) e credenciais inválidas retornam 401")
    void shouldAuthenticateValidUserAndRejectInvalidCredentials() throws Exception {
        LoginRequestDTO validLogin = new LoginRequestDTO("supervisor@fieldops.com", "123456");

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validLogin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                .andExpect(jsonPath("$.user.email", is("supervisor@fieldops.com")))
                .andExpect(jsonPath("$.user.role", is("SUPERVISOR")));

        LoginRequestDTO invalidLogin = new LoginRequestDTO("supervisor@fieldops.com", "senha-errada");

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalidLogin)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code", is("UNAUTHORIZED")));
    }

    @Test
    @DisplayName("AC-SECURITY & RN-003/RN-079: Técnico não pode gerenciar usuários nem aprovar/reprovar inspeção (403 Forbidden)")
    void shouldBlockTechnicianFromAdminAndSupervisorActions() throws Exception {
        String techToken = loginAs("tecnico@fieldops.com", "123456");

        // Técnico tentando listar usuários administrativos -> 403
        mockMvc.perform(get("/api/v1/users")
                        .header("Authorization", "Bearer " + techToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is("FORBIDDEN")));

        // Técnico tentando aprovar inspeção -> 403
        Inspection submitted = inspectionRepository.findAll().stream()
                .filter(i -> i.getStatus() == InspectionStatus.SUBMITTED)
                .findFirst()
                .orElseThrow();

        mockMvc.perform(post("/api/v1/inspections/" + submitted.getId() + "/approve")
                        .header("Authorization", "Bearer " + techToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code", is("FORBIDDEN")));
    }

    @Test
    @DisplayName("Testes 04, 05, 06, 07, 08, 10, 11 e 12: Fluxo Dourado Completo Ponta a Ponta (Web + Mobile + QR + Foto + NC + Revisão)")
    void shouldExecuteCompleteGoldenFlowFromRegistrationToMobileReviewUpdate() throws Exception {
        String supToken = loginAs("supervisor@fieldops.com", "123456");
        UUID techId = userRepository.findByEmail("tecnico@fieldops.com").orElseThrow().getId();

        // TESTE 04: Cadastros encadeados (Cliente -> Local -> Equipamento com QR Code)
        CreateClientDTO clientDto = CreateClientDTO.builder()
                .name("Indústria Teste Banca S.A.")
                .cnpj("12.345.678/0001-99")
                .email("contato@banca.com.br")
                .phone("(11) 99999-8888")
                .build();

        MvcResult clientRes = mockMvc.perform(post("/api/v1/clients")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(clientDto)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name", is("Indústria Teste Banca S.A.")))
                .andReturn();
        UUID clientId = UUID.fromString(objectMapper.readTree(clientRes.getResponse().getContentAsString()).get("id").asText());

        CreateSiteDTO siteDto = CreateSiteDTO.builder()
                .clientId(clientId)
                .name("Planta Sorocaba Unidade 01")
                .city("Sorocaba")
                .state("SP")
                .address("Av. Industrial, 500")
                .supervisor("Roberto Silva")
                .build();

        MvcResult siteRes = mockMvc.perform(post("/api/v1/sites")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(siteDto)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerName", is("Indústria Teste Banca S.A.")))
                .andReturn();
        UUID siteId = UUID.fromString(objectMapper.readTree(siteRes.getResponse().getContentAsString()).get("id").asText());

        String qrCode = "QR-BANCA-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        CreateEquipmentDTO eqDto = CreateEquipmentDTO.builder()
                .siteId(siteId)
                .name("Compressor Parafuso Banca 01")
                .type("Compressor de Ar")
                .serialNumber("SN-BANCA-001")
                .qrCodeId(qrCode)
                .status("OK")
                .build();

        MvcResult eqRes = mockMvc.perform(post("/api/v1/equipment")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(eqDto)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.qrCode", is(qrCode)))
                .andReturn();
        UUID equipmentId = UUID.fromString(objectMapper.readTree(eqRes.getResponse().getContentAsString()).get("id").asText());

        // Recarregar listagem de equipamentos filtrada pelo local
        mockMvc.perform(get("/api/v1/equipment").param("siteId", siteId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id", is(equipmentId.toString())));

        // TESTE 05: Criar e publicar Modelo de Inspeção com 1 seção e 2 itens (obrigatórios)
        CreateTemplateDTO.CreateItemDTO item1 = CreateTemplateDTO.CreateItemDTO.builder()
                .title("Pressão de operação está dentro da faixa nominal?")
                .responseType("CONFORM_NON_CONFORM")
                .required(true)
                .observationRequiredOnFailure(true)
                .evidenceRequiredOnFailure(true)
                .displayOrder(1)
                .build();

        CreateTemplateDTO.CreateItemDTO item2 = CreateTemplateDTO.CreateItemDTO.builder()
                .title("Válvula de segurança sem sinais de vazamento?")
                .responseType("CONFORM_NON_CONFORM")
                .required(true)
                .displayOrder(2)
                .build();

        CreateTemplateDTO.CreateSectionDTO section = CreateTemplateDTO.CreateSectionDTO.builder()
                .title("Verificação Operacional e Segurança")
                .displayOrder(1)
                .items(List.of(item1, item2))
                .build();

        CreateTemplateDTO templateDto = CreateTemplateDTO.builder()
                .title("Checklist Oficial Banca Compressores")
                .description("Modelo criado durante validação ponta a ponta")
                .category("Compressores")
                .sections(List.of(section))
                .build();

        MvcResult tmplRes = mockMvc.perform(post("/api/v1/inspection-templates")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(templateDto)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.itemsCount", is(2)))
                .andReturn();
        UUID templateId = UUID.fromString(objectMapper.readTree(tmplRes.getResponse().getContentAsString()).get("id").asText());

        // Publicar nova versão imutável (v2) preservando seções e itens
        mockMvc.perform(post("/api/v1/inspection-templates/" + templateId + "/publish")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Checklist Oficial Banca Compressores v2\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versionNumber", is(2)));

        // TESTE 06: Agendar e atribuir inspeção ao técnico com geração de snapshots imutáveis
        CreateInspectionDTO inspDto = CreateInspectionDTO.builder()
                .clientId(clientId)
                .siteId(siteId)
                .equipmentId(equipmentId)
                .templateId(templateId)
                .technicianId(techId)
                .title("Inspeção Oficial Banca")
                .priority("HIGH")
                .build();

        MvcResult inspRes = mockMvc.perform(post("/api/v1/inspections")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(inspDto)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status", is("ASSIGNED")))
                .andExpect(jsonPath("$.itemsCount", is(2)))
                .andReturn();
        JsonNode createdInsp = objectMapper.readTree(inspRes.getResponse().getContentAsString());
        UUID inspectionId = UUID.fromString(createdInsp.get("id").asText());
        UUID snapItem1Id = UUID.fromString(createdInsp.get("items").get(0).get("id").asText());
        UUID snapItem2Id = UUID.fromString(createdInsp.get("items").get(1).get("id").asText());

        // TESTE 07: Recebimento mobile e validação de QR Code
        mockMvc.perform(get("/equipments/code/" + qrCode))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", is(equipmentId.toString())));

        // QR Code incorreto deve ser recusado com 422 QR_CODE_MISMATCH
        mockMvc.perform(post("/api/v1/inspections/" + inspectionId + "/start")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrCode\":\"QR-ERRADO-999\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code", is("QR_CODE_MISMATCH")));

        // QR Code correto + GPS inicia a inspeção
        mockMvc.perform(post("/api/v1/inspections/" + inspectionId + "/start")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"qrCode\":\"" + qrCode + "\",\"latitude\":\"-23.5015\",\"longitude\":\"-47.4526\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("IN_PROGRESS")));

        // TESTE 08: Execução com resposta Conforme + resposta Não Conforme + Foto Base64 + geração automática de NC e Evidence
        long evidencesBefore = evidenceRepository.count();
        long ncsBefore = nonConformityRepository.findByInspectionIdOrderByCreatedAtDesc(inspectionId).size();

        mockMvc.perform(post("/inspections/" + inspectionId + "/answers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "questionId", snapItem1Id.toString(),
                                "userId", techId.toString(),
                                "value", "Não",
                                "observation", "Pressão oscilando acima do limite de 9 bar.",
                                "photoUrl", "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA=="
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.conformity", is("NON_CONFORMING")));

        mockMvc.perform(post("/inspections/" + inspectionId + "/answers")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "questionId", snapItem2Id.toString(),
                                "userId", techId.toString(),
                                "value", "Sim",
                                "observation", "Válvula íntegra e lacrada."
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.conformity", is("CONFORMING")));

        assertEquals(evidencesBefore + 1, evidenceRepository.count(), "Foto deve gerar registro na tabela evidences");
        assertEquals(ncsBefore + 1, nonConformityRepository.findByInspectionIdOrderByCreatedAtDesc(inspectionId).size(),
                "Item Não Conforme deve abrir Não Conformidade automática");

        // Concluir inspeção pelo mobile -> status SUBMITTED
        mockMvc.perform(patch("/inspections/" + inspectionId + "/complete")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "userId", techId.toString(),
                                "observation", "Execução concluída em campo."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("COMPLETED")));

        // Conferir no endpoint Web que status é SUBMITTED e foto está preservada
        mockMvc.perform(get("/api/v1/inspections/" + inspectionId)
                        .header("Authorization", "Bearer " + supToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("SUBMITTED")))
                .andExpect(jsonPath("$.nonConformityCount", is(1)))
                .andExpect(jsonPath("$.answers[?(@.photoUrl != null)]", not(empty())));

        // TESTE 11: Supervisor revisa no Web — bloqueia reprovação sem motivo, depois reprova com motivo ou aprova
        mockMvc.perform(post("/api/v1/inspections/" + inspectionId + "/begin-review")
                        .header("Authorization", "Bearer " + supToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", is("UNDER_REVIEW")));

        ReviewDecisionRequestDTO approveDto = ReviewDecisionRequestDTO.builder()
                .reason("Aprovado após análise técnica das evidências e abertura de OS corretiva.")
                .comments("Equipamento liberado com monitoramento.")
                .build();

        mockMvc.perform(post("/api/v1/inspections/" + inspectionId + "/approve")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(approveDto)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.decision", is("APPROVED")));

        // TESTE 12: Atualização no Mobile mostra reviewStatus = APPROVED e parecer do supervisor
        mockMvc.perform(get("/inspections/" + inspectionId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewStatus", is("APPROVED")))
                .andExpect(jsonPath("$.reviewObservation", containsString("Aprovado")));
    }

    @Test
    @DisplayName("Teste 10 & RN-067/RN-068/RN-076: Sincronização Outbox processa lote de forma idempotente e protege inspeções aprovadas")
    void shouldProcessOutboxPushIdempotentlyWithoutDuplication() throws Exception {
        Inspection assignedInspection = inspectionRepository.findAll().stream()
                .filter(i -> i.getStatus() == InspectionStatus.ASSIGNED || i.getStatus() == InspectionStatus.IN_PROGRESS)
                .findFirst()
                .orElseThrow();
        UUID assignedInspectionId = assignedInspection.getId();
        UUID operationId = UUID.randomUUID();

        SyncPushRequestDTO.SyncOperationDTO startOp = new SyncPushRequestDTO.SyncOperationDTO(
                operationId,
                "INSPECTION",
                assignedInspectionId,
                "START",
                0,
                Map.of(
                        "inspectionId", assignedInspectionId.toString(),
                        "latitude", "-20.2820",
                        "longitude", "-40.2440"
                )
        );

        SyncPushRequestDTO pushRequest = SyncPushRequestDTO.builder()
                .deviceId(UUID.randomUUID())
                .operations(List.of(startOp))
                .build();

        // 1º envio: APPLIED
        mockMvc.perform(post("/api/v1/mobile/sync/push")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pushRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].operationId", is(operationId.toString())))
                .andExpect(jsonPath("$.results[0].status", is("APPLIED")));

        // 2º envio idêntico: ALREADY_APPLIED sem duplicar (RN-068)
        mockMvc.perform(post("/api/v1/mobile/sync/push")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pushRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].operationId", is(operationId.toString())))
                .andExpect(jsonPath("$.results[0].status", is("ALREADY_APPLIED")));

        // Tentativa de alterar inspeção já APPROVED via Outbox: CONFLICT (RN-076)
        Inspection approvedInspection = inspectionRepository.findAll().stream()
                .filter(i -> i.getStatus() == InspectionStatus.APPROVED)
                .findFirst()
                .orElseThrow();

        SyncPushRequestDTO conflictRequest = SyncPushRequestDTO.builder()
                .deviceId(UUID.randomUUID())
                .operations(List.of(new SyncPushRequestDTO.SyncOperationDTO(
                        UUID.randomUUID(),
                        "INSPECTION",
                        approvedInspection.getId(),
                        "COMPLETE",
                        1,
                        Map.of("inspectionId", approvedInspection.getId().toString())
                )))
                .build();

        mockMvc.perform(post("/api/v1/mobile/sync/push")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(conflictRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].status", is("CONFLICT")));
    }

    @Test
    @DisplayName("AC-REVIEW & RN-080/RN-082/RN-086: Reprovação sem motivo é bloqueada (422), histórico de auditoria existe e aprovada não pode ser cancelada")
    void shouldEnforceRejectionReasonAndRecordAuditHistory() throws Exception {
        String supToken = loginAs("supervisor@fieldops.com", "123456");

        Inspection submittedInspection = inspectionRepository.findAll().stream()
                .filter(i -> i.getStatus() == InspectionStatus.SUBMITTED)
                .findFirst()
                .orElseThrow();
        UUID submittedInspectionId = submittedInspection.getId();

        // 1. Reprovar sem motivo -> 422 REASON_REQUIRED (RN-080)
        ReviewDecisionRequestDTO emptyReject = ReviewDecisionRequestDTO.builder()
                .reason("")
                .build();

        mockMvc.perform(post("/api/v1/inspections/" + submittedInspectionId + "/reject")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(emptyReject)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code", is("REASON_REQUIRED")));

        // 2. Consultar histórico de auditoria (RN-086)
        mockMvc.perform(get("/api/v1/inspections/" + submittedInspectionId + "/history")
                        .header("Authorization", "Bearer " + supToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())))
                .andExpect(jsonPath("$[0].action", notNullValue()));

        // 3. Tentar cancelar uma inspeção já APROVADA -> 422 CANNOT_CANCEL_APPROVED (RN-030 / RN-082)
        Inspection approvedInspection = inspectionRepository.findAll().stream()
                .filter(i -> i.getStatus() == InspectionStatus.APPROVED)
                .findFirst()
                .orElseThrow();
        mockMvc.perform(post("/api/v1/inspections/" + approvedInspection.getId() + "/cancel")
                        .header("Authorization", "Bearer " + supToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\":\"Tentativa indevida\"}"))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code", is("CANNOT_CANCEL_APPROVED")));
    }
}
