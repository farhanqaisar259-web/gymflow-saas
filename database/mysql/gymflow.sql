/*M!999999\- enable the sandbox mode */ 

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
DROP TABLE IF EXISTS `accounting_ledgers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_ledgers` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned DEFAULT NULL,
  `person_id` int(10) unsigned DEFAULT NULL,
  `vendor_id` int(10) unsigned DEFAULT NULL,
  `code` varchar(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(180) NOT NULL,
  `ledger_type` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `account_category` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `parent_ledger_id` int(10) unsigned DEFAULT NULL,
  `control_account_id` int(10) unsigned DEFAULT NULL,
  `is_postable` tinyint(1) NOT NULL DEFAULT 1,
  `is_control_account` tinyint(1) NOT NULL DEFAULT 0,
  `system_key` varchar(60) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_ledgers_org_code_uq` (`organization_id`,`code`),
  UNIQUE KEY `accounting_ledgers_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `accounting_ledgers_org_member_uq` (`organization_id`,`member_id`),
  UNIQUE KEY `accounting_ledgers_org_system_uq` (`organization_id`,`system_key`),
  KEY `accounting_ledgers_org_type_status_idx` (`organization_id`,`ledger_type`,`status`),
  KEY `accounting_ledgers_org_person_idx` (`organization_id`,`person_id`),
  KEY `accounting_ledgers_org_vendor_idx` (`organization_id`,`vendor_id`),
  KEY `accounting_ledgers_org_parent_idx` (`organization_id`,`parent_ledger_id`),
  KEY `accounting_ledgers_org_control_idx` (`organization_id`,`control_account_id`),
  CONSTRAINT `accounting_ledgers_control_fk` FOREIGN KEY (`organization_id`, `control_account_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`),
  CONSTRAINT `accounting_ledgers_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `accounting_ledgers_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `accounting_ledgers_parent_fk` FOREIGN KEY (`organization_id`, `parent_ledger_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`),
  CONSTRAINT `accounting_ledgers_person_fk` FOREIGN KEY (`organization_id`, `person_id`) REFERENCES `people` (`organization_id`, `id`),
  CONSTRAINT `accounting_ledgers_vendor_fk` FOREIGN KEY (`organization_id`, `vendor_id`) REFERENCES `vendor_profiles` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_payments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_payments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `payment_ledger_id` int(10) unsigned NOT NULL,
  `receipt_transaction_id` int(10) unsigned NOT NULL,
  `payment_date` date NOT NULL,
  `amount` decimal(14,2) NOT NULL,
  `payment_mode` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reference_number` varchar(100) DEFAULT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'posted',
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_payments_org_idempotency_uq` (`organization_id`,`idempotency_key`),
  UNIQUE KEY `accounting_payments_receipt_uq` (`receipt_transaction_id`),
  UNIQUE KEY `accounting_payments_org_id_uq` (`organization_id`,`id`),
  KEY `accounting_payments_ledger_fk` (`organization_id`,`payment_ledger_id`),
  KEY `accounting_payments_transaction_fk` (`organization_id`,`receipt_transaction_id`),
  KEY `accounting_payments_creator_fk` (`created_by_user_id`),
  KEY `accounting_payments_org_member_date_idx` (`organization_id`,`member_id`,`payment_date`),
  KEY `accounting_payments_org_date_mode_idx` (`organization_id`,`payment_date`,`payment_mode`),
  CONSTRAINT `accounting_payments_creator_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `accounting_payments_ledger_fk` FOREIGN KEY (`organization_id`, `payment_ledger_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`),
  CONSTRAINT `accounting_payments_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `accounting_payments_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `accounting_payments_transaction_fk` FOREIGN KEY (`organization_id`, `receipt_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_transaction_entries`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_transaction_entries` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `transaction_id` int(10) unsigned NOT NULL,
  `ledger_id` int(10) unsigned NOT NULL,
  `line_number` smallint(5) unsigned NOT NULL,
  `description` varchar(500) DEFAULT NULL,
  `debit_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `credit_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_entries_transaction_line_uq` (`transaction_id`,`line_number`),
  KEY `accounting_entries_transaction_fk` (`organization_id`,`transaction_id`),
  KEY `accounting_entries_org_ledger_idx` (`organization_id`,`ledger_id`,`transaction_id`),
  CONSTRAINT `accounting_entries_ledger_fk` FOREIGN KEY (`organization_id`, `ledger_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`),
  CONSTRAINT `accounting_entries_transaction_fk` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_transactions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_transactions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `transaction_date` date NOT NULL,
  `description` varchar(500) NOT NULL,
  `transaction_type` varchar(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'posted',
  `source_type` varchar(50) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `source_id` varchar(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reversal_of_transaction_id` int(10) unsigned DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `posted_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_transactions_org_source_uq` (`organization_id`,`source_type`,`source_id`),
  UNIQUE KEY `accounting_transactions_org_idempotency_uq` (`organization_id`,`idempotency_key`),
  UNIQUE KEY `accounting_transactions_org_id_uq` (`organization_id`,`id`),
  KEY `accounting_transactions_reversal_fk` (`organization_id`,`reversal_of_transaction_id`),
  KEY `accounting_transactions_creator_fk` (`created_by_user_id`),
  KEY `accounting_transactions_org_date_idx` (`organization_id`,`transaction_date`,`created_at`),
  KEY `accounting_transactions_reversal_idx` (`reversal_of_transaction_id`),
  CONSTRAINT `accounting_transactions_creator_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `accounting_transactions_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `accounting_transactions_reversal_fk` FOREIGN KEY (`organization_id`, `reversal_of_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_voucher_draft_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_voucher_draft_lines` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `draft_id` int(10) unsigned NOT NULL,
  `ledger_id` int(10) unsigned NOT NULL,
  `line_number` smallint(5) unsigned NOT NULL,
  `description` varchar(500) DEFAULT NULL,
  `debit_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `credit_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_draft_lines_uq` (`draft_id`,`line_number`),
  KEY `accounting_draft_lines_draft_fk` (`organization_id`,`draft_id`),
  KEY `accounting_draft_lines_org_ledger_idx` (`organization_id`,`ledger_id`),
  CONSTRAINT `accounting_draft_lines_draft_fk` FOREIGN KEY (`organization_id`, `draft_id`) REFERENCES `accounting_voucher_drafts` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `accounting_draft_lines_ledger_fk` FOREIGN KEY (`organization_id`, `ledger_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_voucher_drafts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_voucher_drafts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `voucher_type` char(2) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `voucher_date` date NOT NULL,
  `reference_number` varchar(100) DEFAULT NULL,
  `description` varchar(500) NOT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `posted_transaction_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_drafts_org_id_uq` (`organization_id`,`id`),
  KEY `accounting_drafts_creator_fk` (`created_by_user_id`),
  KEY `accounting_drafts_posted_fk` (`organization_id`,`posted_transaction_id`),
  KEY `accounting_drafts_org_date_idx` (`organization_id`,`voucher_date`,`created_at`),
  CONSTRAINT `accounting_drafts_creator_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `accounting_drafts_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `accounting_drafts_posted_fk` FOREIGN KEY (`organization_id`, `posted_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_voucher_sequences`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_voucher_sequences` (
  `organization_id` int(10) unsigned NOT NULL,
  `voucher_type` char(2) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `next_number` bigint(20) unsigned NOT NULL DEFAULT 1,
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`organization_id`,`voucher_type`),
  CONSTRAINT `accounting_voucher_sequences_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `accounting_vouchers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `accounting_vouchers` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `transaction_id` int(10) unsigned NOT NULL,
  `voucher_type` char(2) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `voucher_number` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `voucher_date` date NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'posted',
  `reference_number` varchar(100) DEFAULT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `reversal_of_voucher_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `accounting_vouchers_org_number_uq` (`organization_id`,`voucher_number`),
  UNIQUE KEY `accounting_vouchers_transaction_uq` (`transaction_id`),
  UNIQUE KEY `accounting_vouchers_org_id_uq` (`organization_id`,`id`),
  KEY `accounting_vouchers_transaction_fk` (`organization_id`,`transaction_id`),
  KEY `accounting_vouchers_reversal_fk` (`organization_id`,`reversal_of_voucher_id`),
  KEY `accounting_vouchers_org_date_type_idx` (`organization_id`,`voucher_date`,`voucher_type`),
  CONSTRAINT `accounting_vouchers_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `accounting_vouchers_reversal_fk` FOREIGN KEY (`organization_id`, `reversal_of_voucher_id`) REFERENCES `accounting_vouchers` (`organization_id`, `id`),
  CONSTRAINT `accounting_vouchers_transaction_fk` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `admissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `admissions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `plan_id` int(10) unsigned NOT NULL,
  `subscription_id` int(10) unsigned NOT NULL,
  `admission_date` date NOT NULL,
  `start_on` date NOT NULL,
  `end_on` date NOT NULL,
  `currency_code` char(3) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `gross_amount` decimal(14,2) NOT NULL,
  `discount_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `additional_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `net_amount` decimal(14,2) NOT NULL,
  `paid_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `charge_transaction_id` int(10) unsigned NOT NULL,
  `initial_receipt_transaction_id` int(10) unsigned DEFAULT NULL,
  `charge_reversal_transaction_id` int(10) unsigned DEFAULT NULL,
  `receipt_reversal_transaction_id` int(10) unsigned DEFAULT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `cancelled_by_user_id` int(10) unsigned DEFAULT NULL,
  `cancelled_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `admissions_org_idempotency_uq` (`organization_id`,`idempotency_key`),
  UNIQUE KEY `admissions_subscription_uq` (`subscription_id`),
  UNIQUE KEY `admissions_org_id_uq` (`organization_id`,`id`),
  KEY `admissions_plan_fk` (`organization_id`,`plan_id`),
  KEY `admissions_subscription_fk` (`organization_id`,`member_id`,`subscription_id`),
  KEY `admissions_charge_fk` (`organization_id`,`charge_transaction_id`),
  KEY `admissions_receipt_fk` (`organization_id`,`initial_receipt_transaction_id`),
  KEY `admissions_charge_reversal_fk` (`organization_id`,`charge_reversal_transaction_id`),
  KEY `admissions_receipt_reversal_fk` (`organization_id`,`receipt_reversal_transaction_id`),
  KEY `admissions_creator_fk` (`created_by_user_id`),
  KEY `admissions_canceller_fk` (`cancelled_by_user_id`),
  KEY `admissions_org_member_date_idx` (`organization_id`,`member_id`,`admission_date`),
  KEY `admissions_org_date_status_idx` (`organization_id`,`admission_date`,`status`),
  CONSTRAINT `admissions_canceller_fk` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `admissions_charge_fk` FOREIGN KEY (`organization_id`, `charge_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `admissions_charge_reversal_fk` FOREIGN KEY (`organization_id`, `charge_reversal_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `admissions_creator_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `admissions_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `admissions_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `admissions_plan_fk` FOREIGN KEY (`organization_id`, `plan_id`) REFERENCES `membership_plans` (`organization_id`, `id`),
  CONSTRAINT `admissions_receipt_fk` FOREIGN KEY (`organization_id`, `initial_receipt_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `admissions_receipt_reversal_fk` FOREIGN KEY (`organization_id`, `receipt_reversal_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `admissions_subscription_fk` FOREIGN KEY (`organization_id`, `member_id`, `subscription_id`) REFERENCES `member_subscriptions` (`organization_id`, `member_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `ai_action_approvals`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_action_approvals` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `conversation_id` int(10) unsigned NOT NULL,
  `user_message_id` int(10) unsigned NOT NULL,
  `action_key` varchar(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `arguments_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`arguments_json`)),
  `arguments_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `approval_token_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `status` varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'pending',
  `expires_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `confirmed_at` timestamp(3) NULL DEFAULT NULL,
  `completed_at` timestamp(3) NULL DEFAULT NULL,
  `result_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`result_json`)),
  `error_code` varchar(64) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `ai_action_approvals_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `ai_action_approvals_proposal_uq` (`organization_id`,`user_message_id`,`action_key`,`arguments_hash`),
  KEY `ai_action_approvals_user_fk` (`user_id`),
  KEY `ai_action_approvals_owner_status_idx` (`organization_id`,`user_id`,`status`,`expires_at`),
  KEY `ai_action_approvals_conversation_idx` (`organization_id`,`conversation_id`,`user_message_id`),
  CONSTRAINT `ai_action_approvals_conversation_fk` FOREIGN KEY (`organization_id`, `conversation_id`) REFERENCES `ai_conversations` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `ai_action_approvals_message_fk` FOREIGN KEY (`organization_id`, `user_message_id`) REFERENCES `ai_messages` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `ai_action_approvals_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `ai_action_approvals_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `ai_conversations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_conversations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `title` varchar(160) NOT NULL,
  `mode` varchar(24) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'chat',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `deleted_at` timestamp(3) NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ai_conversations_org_id_uq` (`organization_id`,`id`),
  KEY `ai_conversations_user_fk` (`user_id`),
  KEY `ai_conversations_org_user_updated_idx` (`organization_id`,`user_id`,`deleted_at`,`updated_at`),
  KEY `ai_conversations_org_user_created_idx` (`organization_id`,`user_id`,`created_at`),
  CONSTRAINT `ai_conversations_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `ai_conversations_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `ai_memories`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_memories` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `category` varchar(32) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `memory_key` varchar(120) NOT NULL,
  `memory_value` text NOT NULL,
  `source` varchar(32) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'user_explicit',
  `importance` tinyint(3) unsigned NOT NULL DEFAULT 1,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `deleted_at` timestamp(3) NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `ai_memories_org_id_uq` (`organization_id`,`id`),
  KEY `ai_memories_user_fk` (`user_id`),
  KEY `ai_memories_org_user_cat_idx` (`organization_id`,`user_id`,`category`,`deleted_at`),
  KEY `ai_memories_org_user_updated_idx` (`organization_id`,`user_id`,`deleted_at`,`updated_at`),
  CONSTRAINT `ai_memories_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `ai_memories_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `ai_messages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `ai_messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `conversation_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned DEFAULT NULL,
  `role` varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `content` text NOT NULL,
  `client_request_id` char(36) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `reply_to_message_id` int(10) unsigned DEFAULT NULL,
  `provider_response_id` varchar(128) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `metadata_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL CHECK (json_valid(`metadata_json`)),
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `ai_messages_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `ai_messages_org_user_request_uq` (`organization_id`,`user_id`,`client_request_id`),
  UNIQUE KEY `ai_messages_reply_uq` (`reply_to_message_id`),
  KEY `ai_messages_user_fk` (`user_id`),
  KEY `ai_messages_reply_fk` (`organization_id`,`reply_to_message_id`),
  KEY `ai_messages_org_user_created_idx` (`organization_id`,`user_id`,`created_at`),
  KEY `ai_messages_org_conversation_created_idx` (`organization_id`,`conversation_id`,`created_at`),
  KEY `ai_messages_conversation_created_idx` (`conversation_id`,`created_at`),
  CONSTRAINT `ai_messages_conversation_fk` FOREIGN KEY (`organization_id`, `conversation_id`) REFERENCES `ai_conversations` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `ai_messages_reply_fk` FOREIGN KEY (`organization_id`, `reply_to_message_id`) REFERENCES `ai_messages` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `ai_messages_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `attendance_check_ins`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_check_ins` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `subscription_id` int(10) unsigned NOT NULL,
  `checked_in_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `checked_out_at` timestamp(3) NULL DEFAULT NULL,
  `business_date` date NOT NULL,
  `checked_in_by_user_id` int(10) unsigned DEFAULT NULL,
  `checked_out_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `attendance_one_per_day_uq` (`organization_id`,`member_id`,`business_date`),
  KEY `attendance_subscription_fk` (`organization_id`,`member_id`,`subscription_id`),
  KEY `attendance_checked_in_by_fk` (`checked_in_by_user_id`),
  KEY `attendance_org_day_time_idx` (`organization_id`,`business_date`,`checked_in_at`,`id`),
  KEY `attendance_org_member_time_idx` (`organization_id`,`member_id`,`checked_in_at`,`id`),
  KEY `attendance_checkout_user_fk` (`checked_out_by_user_id`),
  CONSTRAINT `attendance_checked_in_by_fk` FOREIGN KEY (`checked_in_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `attendance_checkout_user_fk` FOREIGN KEY (`checked_out_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `attendance_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `attendance_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `attendance_subscription_fk` FOREIGN KEY (`organization_id`, `member_id`, `subscription_id`) REFERENCES `member_subscriptions` (`organization_id`, `member_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `attendance_corrections`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `attendance_corrections` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `check_in_id` int(10) unsigned NOT NULL,
  `old_checked_in_at` datetime(3) NOT NULL,
  `old_checked_out_at` datetime(3) DEFAULT NULL,
  `new_checked_in_at` datetime(3) NOT NULL,
  `new_checked_out_at` datetime(3) DEFAULT NULL,
  `reason` varchar(500) NOT NULL,
  `corrected_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `check_in_id` (`check_in_id`),
  KEY `corrected_by_user_id` (`corrected_by_user_id`),
  KEY `organization_id` (`organization_id`,`check_in_id`,`created_at`),
  CONSTRAINT `attendance_corrections_ibfk_1` FOREIGN KEY (`check_in_id`) REFERENCES `attendance_check_ins` (`id`),
  CONSTRAINT `attendance_corrections_ibfk_2` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `attendance_corrections_ibfk_3` FOREIGN KEY (`corrected_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `document_attachments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `document_attachments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `document_id` int(10) unsigned NOT NULL,
  `entity_type` varchar(30) NOT NULL,
  `entity_id` varchar(64) NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`document_id`,`entity_type`,`entity_id`),
  CONSTRAINT `document_attachments_ibfk_1` FOREIGN KEY (`organization_id`, `document_id`) REFERENCES `documents` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `document_folders`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `document_folders` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `parent_id` int(10) unsigned DEFAULT NULL,
  `name` varchar(180) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`parent_id`,`name`),
  KEY `created_by_user_id` (`created_by_user_id`),
  CONSTRAINT `document_folders_ibfk_1` FOREIGN KEY (`organization_id`, `parent_id`) REFERENCES `document_folders` (`organization_id`, `id`),
  CONSTRAINT `document_folders_ibfk_2` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `document_folders_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `documents`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `documents` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `folder_id` int(10) unsigned DEFAULT NULL,
  `storage_key` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `original_name` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `size_bytes` int(10) unsigned NOT NULL,
  `sha256` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `sensitivity` varchar(20) NOT NULL DEFAULT 'standard',
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `uploaded_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `deleted_at` timestamp(3) NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `storage_key` (`storage_key`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`folder_id`,`original_name`,`status`),
  KEY `uploaded_by_user_id` (`uploaded_by_user_id`),
  CONSTRAINT `documents_ibfk_1` FOREIGN KEY (`organization_id`, `folder_id`) REFERENCES `document_folders` (`organization_id`, `id`),
  CONSTRAINT `documents_ibfk_2` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `employee_profiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `employee_profiles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `person_id` int(10) unsigned NOT NULL,
  `department_id` int(10) unsigned DEFAULT NULL,
  `designation_id` int(10) unsigned DEFAULT NULL,
  `shift_id` int(10) unsigned DEFAULT NULL,
  `manager_employee_id` int(10) unsigned DEFAULT NULL,
  `job_title` varchar(100) DEFAULT NULL,
  `employee_code` varchar(50) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `hire_date` date DEFAULT NULL,
  `end_date` date DEFAULT NULL,
  `base_salary` decimal(14,2) NOT NULL DEFAULT 0.00,
  `emergency_contact_name` varchar(150) DEFAULT NULL,
  `emergency_contact_phone` varchar(40) DEFAULT NULL,
  `employment_type` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'full_time',
  `is_trainer` tinyint(1) NOT NULL DEFAULT 0,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `employee_profiles_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `employee_profiles_org_person_uq` (`organization_id`,`person_id`),
  UNIQUE KEY `employee_profiles_org_code_uq` (`organization_id`,`employee_code`),
  KEY `employee_profiles_dept_fk` (`organization_id`,`department_id`),
  KEY `employee_profiles_org_status_idx` (`organization_id`,`status`,`created_at`),
  KEY `employee_profiles_designation_fk` (`organization_id`,`designation_id`),
  KEY `employee_profiles_shift_fk` (`organization_id`,`shift_id`),
  KEY `employee_profiles_manager_fk` (`organization_id`,`manager_employee_id`),
  CONSTRAINT `employee_profiles_dept_fk` FOREIGN KEY (`organization_id`, `department_id`) REFERENCES `hr_departments` (`organization_id`, `id`),
  CONSTRAINT `employee_profiles_designation_fk` FOREIGN KEY (`organization_id`, `designation_id`) REFERENCES `hr_designations` (`organization_id`, `id`),
  CONSTRAINT `employee_profiles_manager_fk` FOREIGN KEY (`organization_id`, `manager_employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `employee_profiles_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `employee_profiles_person_fk` FOREIGN KEY (`organization_id`, `person_id`) REFERENCES `people` (`organization_id`, `id`),
  CONSTRAINT `employee_profiles_shift_fk` FOREIGN KEY (`organization_id`, `shift_id`) REFERENCES `hr_shifts` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `facility_cleaning_tasks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `facility_cleaning_tasks` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `zone_name` varchar(120) NOT NULL,
  `shift_label` varchar(40) NOT NULL DEFAULT 'Morning',
  `task_date` date NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'pending',
  `assigned_user_id` int(10) unsigned DEFAULT NULL,
  `completed_by_user_id` int(10) unsigned DEFAULT NULL,
  `completed_at` timestamp(3) NULL DEFAULT NULL,
  `notes` varchar(500) DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `fct_org_date_idx` (`organization_id`,`task_date`),
  CONSTRAINT `fct_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `game_results`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `game_results` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `client_run_id` char(36) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `game_key` varchar(32) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `difficulty` varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `score` int(10) unsigned NOT NULL,
  `duration_ms` int(10) unsigned NOT NULL,
  `metrics_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`metrics_json`)),
  `completed_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `game_results_org_user_run_uq` (`organization_id`,`user_id`,`client_run_id`),
  KEY `game_results_user_fk` (`user_id`),
  KEY `game_results_leaderboard_idx` (`organization_id`,`game_key`,`difficulty`,`score`,`duration_ms`,`completed_at`),
  KEY `game_results_org_completed_idx` (`organization_id`,`completed_at`),
  KEY `game_results_org_user_game_idx` (`organization_id`,`user_id`,`game_key`,`difficulty`),
  CONSTRAINT `game_results_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `game_results_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `goods_receipts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `goods_receipts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `purchase_order_id` int(10) unsigned NOT NULL,
  `receipt_number` varchar(40) NOT NULL,
  `received_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `received_by_user_id` int(10) unsigned DEFAULT NULL,
  `idempotency_key` varchar(100) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'posted',
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`receipt_number`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`idempotency_key`),
  KEY `organization_id_4` (`organization_id`,`purchase_order_id`),
  KEY `received_by_user_id` (`received_by_user_id`),
  CONSTRAINT `goods_receipts_ibfk_1` FOREIGN KEY (`organization_id`, `purchase_order_id`) REFERENCES `purchase_orders` (`organization_id`, `id`),
  CONSTRAINT `goods_receipts_ibfk_2` FOREIGN KEY (`received_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `gym_members`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `gym_members` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `member_number` bigint(20) unsigned DEFAULT NULL,
  `organization_id` int(10) unsigned NOT NULL,
  `person_id` int(10) unsigned DEFAULT NULL,
  `first_name` varchar(100) NOT NULL,
  `last_name` varchar(100) NOT NULL,
  `email` varchar(320) DEFAULT NULL,
  `phone` varchar(40) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `emergency_contact_name` varchar(150) DEFAULT NULL,
  `emergency_contact_phone` varchar(40) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `joined_on` date NOT NULL,
  `archived_at` timestamp(3) NULL DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `updated_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `user_id` int(10) unsigned DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `gym_members_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `gym_members_member_number_uq` (`member_number`),
  KEY `gym_members_created_by_fk` (`created_by_user_id`),
  KEY `gym_members_updated_by_fk` (`updated_by_user_id`),
  KEY `gym_members_org_status_created_idx` (`organization_id`,`status`,`created_at`),
  KEY `gym_members_org_member_number_idx` (`organization_id`,`member_number`),
  KEY `gym_members_org_name_idx` (`organization_id`,`last_name`,`first_name`),
  KEY `gym_members_org_person_idx` (`organization_id`,`person_id`),
  CONSTRAINT `gym_members_created_by_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `gym_members_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `gym_members_person_fk` FOREIGN KEY (`organization_id`, `person_id`) REFERENCES `people` (`organization_id`, `id`),
  CONSTRAINT `gym_members_updated_by_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_attendance_corrections`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_attendance_corrections` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `attendance_id` int(10) unsigned NOT NULL,
  `previous_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`previous_data`)),
  `reason` varchar(500) NOT NULL,
  `corrected_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `corrected_by_user_id` (`corrected_by_user_id`),
  KEY `organization_id` (`organization_id`,`attendance_id`,`created_at`),
  CONSTRAINT `hr_attendance_corrections_ibfk_1` FOREIGN KEY (`organization_id`, `attendance_id`) REFERENCES `hr_employee_attendance` (`organization_id`, `id`),
  CONSTRAINT `hr_attendance_corrections_ibfk_2` FOREIGN KEY (`corrected_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_departments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_departments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `updated_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `hr_departments_org_code_uq` (`organization_id`,`code`),
  UNIQUE KEY `hr_departments_org_name_uq` (`organization_id`,`name`),
  UNIQUE KEY `hr_departments_org_id_uq` (`organization_id`,`id`),
  KEY `hr_departments_created_by_fk` (`created_by_user_id`),
  KEY `hr_departments_updated_by_fk` (`updated_by_user_id`),
  KEY `hr_departments_org_status_name_idx` (`organization_id`,`status`,`name`),
  CONSTRAINT `hr_departments_created_by_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `hr_departments_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `hr_departments_updated_by_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_designations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_designations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`code`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`name`),
  KEY `organization_id_4` (`organization_id`,`status`,`name`),
  CONSTRAINT `hr_designations_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_employee_attendance`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_employee_attendance` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `shift_id` int(10) unsigned DEFAULT NULL,
  `business_date` date NOT NULL,
  `checked_in_at` timestamp(3) NULL DEFAULT NULL,
  `checked_out_at` timestamp(3) NULL DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'present',
  `minutes_late` int(10) unsigned NOT NULL DEFAULT 0,
  `minutes_early` int(10) unsigned NOT NULL DEFAULT 0,
  `notes` varchar(1000) DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`employee_id`,`business_date`),
  KEY `organization_id_3` (`organization_id`,`shift_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `organization_id_4` (`organization_id`,`business_date`,`status`),
  CONSTRAINT `hr_employee_attendance_ibfk_1` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_employee_attendance_ibfk_2` FOREIGN KEY (`organization_id`, `shift_id`) REFERENCES `hr_shifts` (`organization_id`, `id`),
  CONSTRAINT `hr_employee_attendance_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_employee_loans`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_employee_loans` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `loan_type` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'advance',
  `principal_amount` decimal(14,2) NOT NULL,
  `request_date` date NOT NULL,
  `reason` varchar(1000) DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'pending',
  `approved_by_user_id` int(10) unsigned DEFAULT NULL,
  `approved_at` timestamp(3) NULL DEFAULT NULL,
  `disbursement_transaction_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `approved_by_user_id` (`approved_by_user_id`),
  KEY `organization_id_2` (`organization_id`,`disbursement_transaction_id`),
  KEY `organization_id_3` (`organization_id`,`employee_id`,`status`),
  CONSTRAINT `hr_employee_loans_ibfk_1` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_employee_loans_ibfk_2` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `hr_employee_loans_ibfk_3` FOREIGN KEY (`organization_id`, `disbursement_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_employee_pay_components`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_employee_pay_components` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `component_id` int(10) unsigned NOT NULL,
  `effective_from` date NOT NULL,
  `effective_to` date DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`employee_id`,`component_id`,`effective_from`),
  KEY `organization_id_2` (`organization_id`,`component_id`),
  CONSTRAINT `hr_employee_pay_components_ibfk_1` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_employee_pay_components_ibfk_2` FOREIGN KEY (`organization_id`, `component_id`) REFERENCES `hr_pay_components` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_leave_requests`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_leave_requests` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `leave_type_id` int(10) unsigned NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `days` decimal(6,2) NOT NULL,
  `reason` varchar(1000) DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'pending',
  `reviewed_by_user_id` int(10) unsigned DEFAULT NULL,
  `reviewed_at` timestamp(3) NULL DEFAULT NULL,
  `review_notes` varchar(1000) DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `organization_id_2` (`organization_id`,`leave_type_id`),
  KEY `reviewed_by_user_id` (`reviewed_by_user_id`),
  KEY `organization_id_3` (`organization_id`,`employee_id`,`start_date`,`end_date`,`status`),
  CONSTRAINT `hr_leave_requests_ibfk_1` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_leave_requests_ibfk_2` FOREIGN KEY (`organization_id`, `leave_type_id`) REFERENCES `hr_leave_types` (`organization_id`, `id`),
  CONSTRAINT `hr_leave_requests_ibfk_3` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_leave_types`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_leave_types` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `annual_entitlement` decimal(6,2) NOT NULL DEFAULT 0.00,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`code`),
  CONSTRAINT `hr_leave_types_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_loan_repayments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_loan_repayments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `loan_id` int(10) unsigned NOT NULL,
  `amount` decimal(14,2) NOT NULL,
  `repayment_date` date NOT NULL,
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `transaction_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`idempotency_key`),
  KEY `organization_id_3` (`organization_id`,`transaction_id`),
  KEY `organization_id_4` (`organization_id`,`loan_id`,`repayment_date`),
  CONSTRAINT `hr_loan_repayments_ibfk_1` FOREIGN KEY (`organization_id`, `loan_id`) REFERENCES `hr_employee_loans` (`organization_id`, `id`),
  CONSTRAINT `hr_loan_repayments_ibfk_2` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_pay_components`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_pay_components` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `component_type` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `calculation_type` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'fixed',
  `value` decimal(14,4) NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`code`),
  CONSTRAINT `hr_pay_components_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_payroll_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_payroll_lines` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `payroll_record_id` int(10) unsigned NOT NULL,
  `component_id` int(10) unsigned DEFAULT NULL,
  `line_type` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `amount` decimal(14,2) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `payroll_record_id` (`payroll_record_id`,`component_id`,`line_type`),
  KEY `organization_id` (`organization_id`,`payroll_record_id`),
  KEY `organization_id_2` (`organization_id`,`component_id`),
  CONSTRAINT `hr_payroll_lines_ibfk_1` FOREIGN KEY (`organization_id`, `payroll_record_id`) REFERENCES `hr_payroll_records` (`organization_id`, `id`),
  CONSTRAINT `hr_payroll_lines_ibfk_2` FOREIGN KEY (`organization_id`, `component_id`) REFERENCES `hr_pay_components` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_payroll_periods`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_payroll_periods` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `name` varchar(120) NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'draft',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`start_date`,`end_date`),
  CONSTRAINT `hr_payroll_periods_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_payroll_records`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_payroll_records` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `period_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `base_pay` decimal(14,2) NOT NULL,
  `gross_pay` decimal(14,2) NOT NULL,
  `total_deductions` decimal(14,2) NOT NULL,
  `net_pay` decimal(14,2) NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'draft',
  `payment_status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'unpaid',
  `recognition_transaction_id` int(10) unsigned DEFAULT NULL,
  `payment_transaction_id` int(10) unsigned DEFAULT NULL,
  `approved_by_user_id` int(10) unsigned DEFAULT NULL,
  `approved_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`period_id`,`employee_id`),
  KEY `organization_id_3` (`organization_id`,`employee_id`),
  KEY `organization_id_4` (`organization_id`,`recognition_transaction_id`),
  KEY `organization_id_5` (`organization_id`,`payment_transaction_id`),
  KEY `approved_by_user_id` (`approved_by_user_id`),
  KEY `organization_id_6` (`organization_id`,`period_id`,`status`),
  CONSTRAINT `hr_payroll_records_ibfk_1` FOREIGN KEY (`organization_id`, `period_id`) REFERENCES `hr_payroll_periods` (`organization_id`, `id`),
  CONSTRAINT `hr_payroll_records_ibfk_2` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_payroll_records_ibfk_3` FOREIGN KEY (`organization_id`, `recognition_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `hr_payroll_records_ibfk_4` FOREIGN KEY (`organization_id`, `payment_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `hr_payroll_records_ibfk_5` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_shifts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_shifts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `name` varchar(120) NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `grace_minutes` smallint(5) unsigned NOT NULL DEFAULT 0,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`code`),
  CONSTRAINT `hr_shifts_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `hr_tasks`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `hr_tasks` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `title` varchar(200) NOT NULL,
  `description` varchar(2000) DEFAULT NULL,
  `assignee_employee_id` int(10) unsigned NOT NULL,
  `priority` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'normal',
  `due_date` date DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'open',
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `completed_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `organization_id_2` (`organization_id`,`assignee_employee_id`,`status`,`due_date`),
  CONSTRAINT `hr_tasks_ibfk_1` FOREIGN KEY (`organization_id`, `assignee_employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`),
  CONSTRAINT `hr_tasks_ibfk_2` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_account_mappings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_account_mappings` (
  `organization_id` int(10) unsigned NOT NULL,
  `mapping_key` varchar(40) NOT NULL,
  `ledger_id` int(10) unsigned NOT NULL,
  PRIMARY KEY (`organization_id`,`mapping_key`),
  KEY `organization_id` (`organization_id`,`ledger_id`),
  CONSTRAINT `inventory_account_mappings_ibfk_1` FOREIGN KEY (`organization_id`, `ledger_id`) REFERENCES `accounting_ledgers` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_balances`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_balances` (
  `organization_id` int(10) unsigned NOT NULL,
  `location_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL DEFAULT 0.000,
  `average_cost` decimal(14,4) NOT NULL DEFAULT 0.0000,
  PRIMARY KEY (`organization_id`,`location_id`,`product_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `inventory_balances_ibfk_1` FOREIGN KEY (`organization_id`, `location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `inventory_balances_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_locations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_locations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `code` varchar(30) NOT NULL,
  `name` varchar(120) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`code`),
  CONSTRAINT `inventory_locations_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_movements`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_movements` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `location_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `movement_type` varchar(30) NOT NULL,
  `quantity_delta` decimal(14,3) NOT NULL,
  `unit_cost` decimal(14,4) NOT NULL DEFAULT 0.0000,
  `source_type` varchar(40) NOT NULL,
  `source_id` varchar(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reason` varchar(500) DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`source_type`,`source_id`,`product_id`),
  KEY `organization_id_2` (`organization_id`,`location_id`),
  KEY `product_id` (`product_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `organization_id_3` (`organization_id`,`product_id`,`created_at`),
  KEY `inventory_movements_org_date_type_idx` (`organization_id`,`created_at`,`movement_type`),
  CONSTRAINT `inventory_movements_ibfk_1` FOREIGN KEY (`organization_id`, `location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `inventory_movements_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`),
  CONSTRAINT `inventory_movements_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_transfer_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_transfer_lines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `transfer_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL,
  `unit_cost` decimal(14,4) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `transfer_id` (`transfer_id`,`product_id`),
  KEY `organization_id` (`organization_id`,`transfer_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `inventory_transfer_lines_ibfk_1` FOREIGN KEY (`organization_id`, `transfer_id`) REFERENCES `inventory_transfers` (`organization_id`, `id`),
  CONSTRAINT `inventory_transfer_lines_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `inventory_transfers`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `inventory_transfers` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `transfer_number` varchar(40) NOT NULL,
  `from_location_id` int(10) unsigned NOT NULL,
  `to_location_id` int(10) unsigned NOT NULL,
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reason` varchar(500) NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`transfer_number`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`idempotency_key`),
  KEY `organization_id_4` (`organization_id`,`from_location_id`),
  KEY `organization_id_5` (`organization_id`,`to_location_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  CONSTRAINT `inventory_transfers_ibfk_1` FOREIGN KEY (`organization_id`, `from_location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `inventory_transfers_ibfk_2` FOREIGN KEY (`organization_id`, `to_location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `inventory_transfers_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `member_fitness_plans`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `member_fitness_plans` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `trainer_user_id` int(10) unsigned DEFAULT NULL,
  `goal` varchar(120) NOT NULL,
  `calories_target` int(10) unsigned DEFAULT NULL,
  `protein_target_g` int(10) unsigned DEFAULT NULL,
  `workout_plan` text NOT NULL,
  `diet_plan` text NOT NULL,
  `notes` varchar(1000) DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `mfp_org_member_idx` (`organization_id`,`member_id`),
  CONSTRAINT `mfp_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `mfp_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `member_subscriptions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `member_subscriptions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `plan_id` int(10) unsigned NOT NULL,
  `plan_name_snapshot` varchar(120) NOT NULL,
  `price_amount_snapshot` decimal(12,2) NOT NULL,
  `currency_code_snapshot` char(3) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `duration_days_snapshot` int(10) unsigned NOT NULL,
  `start_on` date NOT NULL,
  `end_on` date NOT NULL,
  `cancelled_at` timestamp(3) NULL DEFAULT NULL,
  `cancelled_by_user_id` int(10) unsigned DEFAULT NULL,
  `renewed_from_id` int(10) unsigned DEFAULT NULL,
  `active_renewal_flag` tinyint(1) GENERATED ALWAYS AS (nullif(`cancelled_at` is null,0)) STORED,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `member_subscriptions_org_member_id_uq` (`organization_id`,`member_id`,`id`),
  UNIQUE KEY `member_subscriptions_active_renewal_uq` (`renewed_from_id`,`active_renewal_flag`),
  KEY `member_subscriptions_renewal_fk` (`organization_id`,`member_id`,`renewed_from_id`),
  KEY `member_subscriptions_cancelled_by_fk` (`cancelled_by_user_id`),
  KEY `member_subscriptions_created_by_fk` (`created_by_user_id`),
  KEY `member_subscriptions_org_member_dates_idx` (`organization_id`,`member_id`,`start_on`,`id`),
  KEY `member_subscriptions_org_created_idx` (`organization_id`,`created_at`,`id`),
  KEY `member_subscriptions_org_plan_idx` (`organization_id`,`plan_id`),
  CONSTRAINT `member_subscriptions_cancelled_by_fk` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `member_subscriptions_created_by_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `member_subscriptions_member_fk` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `member_subscriptions_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `member_subscriptions_plan_fk` FOREIGN KEY (`organization_id`, `plan_id`) REFERENCES `membership_plans` (`organization_id`, `id`),
  CONSTRAINT `member_subscriptions_renewal_fk` FOREIGN KEY (`organization_id`, `member_id`, `renewed_from_id`) REFERENCES `member_subscriptions` (`organization_id`, `member_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `membership_plans`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `membership_plans` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `name` varchar(120) NOT NULL,
  `description` varchar(1000) DEFAULT NULL,
  `price_amount` decimal(12,2) NOT NULL,
  `currency_code` char(3) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `duration_days` int(10) unsigned NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `updated_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `membership_plans_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `membership_plans_org_name_uq` (`organization_id`,`name`),
  KEY `membership_plans_created_by_fk` (`created_by_user_id`),
  KEY `membership_plans_updated_by_fk` (`updated_by_user_id`),
  KEY `membership_plans_org_status_name_idx` (`organization_id`,`status`,`name`),
  CONSTRAINT `membership_plans_created_by_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `membership_plans_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `membership_plans_updated_by_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `membership_roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `membership_roles` (
  `organization_membership_id` int(10) unsigned NOT NULL,
  `role_id` int(10) unsigned NOT NULL,
  `organization_id` int(10) unsigned NOT NULL,
  PRIMARY KEY (`organization_membership_id`,`role_id`),
  KEY `membership_roles_membership_fk` (`organization_id`,`organization_membership_id`),
  KEY `membership_roles_role_fk` (`organization_id`,`role_id`),
  KEY `membership_roles_role_idx` (`role_id`),
  CONSTRAINT `membership_roles_membership_fk` FOREIGN KEY (`organization_id`, `organization_membership_id`) REFERENCES `organization_memberships` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `membership_roles_role_fk` FOREIGN KEY (`organization_id`, `role_id`) REFERENCES `roles` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `organization_appearance_settings`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `organization_appearance_settings` (
  `organization_id` int(10) unsigned NOT NULL,
  `settings_json` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`settings_json`)),
  `updated_by_user_id` int(10) unsigned DEFAULT NULL,
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`organization_id`),
  KEY `updated_by_user_id` (`updated_by_user_id`),
  CONSTRAINT `organization_appearance_settings_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `organization_appearance_settings_ibfk_2` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `organization_memberships`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `organization_memberships` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `display_name_override` varchar(150) DEFAULT NULL,
  `father_name_override` varchar(150) DEFAULT NULL,
  `phone_override` varchar(40) DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_memberships_org_user_uq` (`organization_id`,`user_id`),
  UNIQUE KEY `organization_memberships_org_id_uq` (`organization_id`,`id`),
  KEY `organization_memberships_user_idx` (`user_id`,`status`),
  KEY `organization_memberships_org_status_idx` (`organization_id`,`status`,`created_at`),
  CONSTRAINT `organization_memberships_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `organization_memberships_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `organization_saas_billing`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `organization_saas_billing` (
  `organization_id` int(10) unsigned NOT NULL,
  `plan_id` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `trial_ends_at` timestamp(3) NULL DEFAULT NULL,
  `pending_plan_id` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `checkout_reference` char(36) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `provider_subscription_id` varchar(120) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `current_period_end` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`organization_id`),
  UNIQUE KEY `checkout_reference` (`checkout_reference`),
  UNIQUE KEY `provider_subscription_id` (`provider_subscription_id`),
  CONSTRAINT `osb_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `organizations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `organizations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(150) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `saas_plan` varchar(30) NOT NULL DEFAULT 'pro',
  `saas_status` varchar(20) NOT NULL DEFAULT 'active',
  `trial_ends_at` timestamp(3) NULL DEFAULT NULL,
  `owner_email` varchar(320) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `organizations_slug_uq` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `people`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `people` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned DEFAULT NULL,
  `first_name` varchar(100) NOT NULL,
  `last_name` varchar(100) NOT NULL,
  `email` varchar(320) DEFAULT NULL,
  `phone` varchar(40) DEFAULT NULL,
  `father_name` varchar(150) DEFAULT NULL,
  `date_of_birth` date DEFAULT NULL,
  `gender` varchar(20) DEFAULT NULL,
  `address` text DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `people_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `people_org_user_uq` (`organization_id`,`user_id`),
  KEY `people_user_fk` (`user_id`),
  KEY `people_org_status_name_idx` (`organization_id`,`status`,`last_name`,`first_name`),
  KEY `people_org_email_idx` (`organization_id`,`email`),
  KEY `people_org_phone_idx` (`organization_id`,`phone`),
  CONSTRAINT `people_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `people_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `permissions` (
  `id` smallint(5) unsigned NOT NULL AUTO_INCREMENT,
  `key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `description` varchar(255) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `permissions_key_uq` (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `products`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `products` (
  `id` bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  `sku` varchar(80) DEFAULT NULL,
  `organization_id` int(10) unsigned NOT NULL,
  `name` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `category` varchar(120) DEFAULT NULL,
  `unit` varchar(30) NOT NULL DEFAULT 'each',
  `barcode` varchar(100) DEFAULT NULL,
  `price` decimal(10,2) NOT NULL,
  `purchase_cost` decimal(14,2) NOT NULL DEFAULT 0.00,
  `reorder_level` decimal(14,3) NOT NULL DEFAULT 0.000,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `item_type` varchar(20) NOT NULL DEFAULT 'product',
  PRIMARY KEY (`id`),
  UNIQUE KEY `products_org_sku_uq` (`organization_id`,`sku`),
  UNIQUE KEY `products_org_barcode_uq` (`organization_id`,`barcode`),
  KEY `products_org_name_idx` (`organization_id`,`name`),
  CONSTRAINT `products_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `purchase_bills`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `purchase_bills` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `purchase_order_id` int(10) unsigned DEFAULT NULL,
  `vendor_id` int(10) unsigned NOT NULL,
  `invoice_reference` varchar(100) NOT NULL,
  `invoice_date` date NOT NULL,
  `total` decimal(14,2) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'draft',
  `posting_transaction_id` int(10) unsigned DEFAULT NULL,
  `paid_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`vendor_id`,`invoice_reference`),
  KEY `organization_id_3` (`organization_id`,`purchase_order_id`),
  KEY `organization_id_4` (`organization_id`,`posting_transaction_id`),
  KEY `purchase_bills_org_date_status_idx` (`organization_id`,`invoice_date`,`status`),
  CONSTRAINT `purchase_bills_ibfk_1` FOREIGN KEY (`organization_id`, `purchase_order_id`) REFERENCES `purchase_orders` (`organization_id`, `id`),
  CONSTRAINT `purchase_bills_ibfk_2` FOREIGN KEY (`organization_id`, `vendor_id`) REFERENCES `vendor_profiles` (`organization_id`, `id`),
  CONSTRAINT `purchase_bills_ibfk_3` FOREIGN KEY (`organization_id`, `posting_transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `purchase_order_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `purchase_order_lines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `purchase_order_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL,
  `unit_cost` decimal(14,2) NOT NULL,
  `discount_amount` decimal(14,2) NOT NULL DEFAULT 0.00,
  `line_total` decimal(14,2) NOT NULL,
  `received_quantity` decimal(14,3) NOT NULL DEFAULT 0.000,
  PRIMARY KEY (`id`),
  UNIQUE KEY `purchase_order_id` (`purchase_order_id`,`product_id`),
  KEY `organization_id` (`organization_id`,`purchase_order_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `purchase_order_lines_ibfk_1` FOREIGN KEY (`organization_id`, `purchase_order_id`) REFERENCES `purchase_orders` (`organization_id`, `id`),
  CONSTRAINT `purchase_order_lines_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `purchase_orders`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `purchase_orders` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `order_number` varchar(40) NOT NULL,
  `vendor_id` int(10) unsigned NOT NULL,
  `location_id` int(10) unsigned NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'draft',
  `order_date` date NOT NULL,
  `subtotal` decimal(14,2) NOT NULL,
  `total` decimal(14,2) NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `approved_by_user_id` int(10) unsigned DEFAULT NULL,
  `approved_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`order_number`),
  KEY `organization_id_3` (`organization_id`,`vendor_id`),
  KEY `organization_id_4` (`organization_id`,`location_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `approved_by_user_id` (`approved_by_user_id`),
  CONSTRAINT `purchase_orders_ibfk_1` FOREIGN KEY (`organization_id`, `vendor_id`) REFERENCES `vendor_profiles` (`organization_id`, `id`),
  CONSTRAINT `purchase_orders_ibfk_2` FOREIGN KEY (`organization_id`, `location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `purchase_orders_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`),
  CONSTRAINT `purchase_orders_ibfk_4` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `purchase_return_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `purchase_return_lines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `return_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL,
  `unit_cost` decimal(14,4) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `return_id` (`return_id`,`product_id`),
  KEY `organization_id` (`organization_id`,`return_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `purchase_return_lines_ibfk_1` FOREIGN KEY (`organization_id`, `return_id`) REFERENCES `purchase_returns` (`organization_id`, `id`),
  CONSTRAINT `purchase_return_lines_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `purchase_returns`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `purchase_returns` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `receipt_id` int(10) unsigned NOT NULL,
  `return_number` varchar(40) NOT NULL,
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reason` varchar(500) NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`return_number`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`idempotency_key`),
  KEY `organization_id_4` (`organization_id`,`receipt_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  CONSTRAINT `purchase_returns_ibfk_1` FOREIGN KEY (`organization_id`, `receipt_id`) REFERENCES `goods_receipts` (`organization_id`, `id`),
  CONSTRAINT `purchase_returns_ibfk_2` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `retail_customer_profiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_customer_profiles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `person_id` int(10) unsigned NOT NULL,
  `customer_code` varchar(50) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `customer_profiles_org_id_uq` (`organization_id`,`id`),
  UNIQUE KEY `customer_profiles_org_person_uq` (`organization_id`,`person_id`),
  KEY `customer_profiles_org_status_idx` (`organization_id`,`status`,`created_at`),
  CONSTRAINT `customer_profiles_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `customer_profiles_person_fk` FOREIGN KEY (`organization_id`, `person_id`) REFERENCES `people` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `retail_return_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_return_lines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `return_id` int(10) unsigned NOT NULL,
  `sale_line_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL,
  `unit_price` decimal(14,2) NOT NULL,
  `unit_cost` decimal(14,4) NOT NULL,
  `line_total` decimal(14,2) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `return_id` (`return_id`,`sale_line_id`),
  KEY `organization_id` (`organization_id`,`return_id`),
  KEY `sale_line_id` (`sale_line_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `retail_return_lines_ibfk_1` FOREIGN KEY (`organization_id`, `return_id`) REFERENCES `retail_returns` (`organization_id`, `id`),
  CONSTRAINT `retail_return_lines_ibfk_2` FOREIGN KEY (`sale_line_id`) REFERENCES `retail_sale_lines` (`id`),
  CONSTRAINT `retail_return_lines_ibfk_3` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `retail_returns`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_returns` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `sale_id` int(10) unsigned NOT NULL,
  `return_number` varchar(40) NOT NULL,
  `refund_total` decimal(14,2) NOT NULL,
  `cost_total` decimal(14,2) NOT NULL,
  `transaction_id` int(10) unsigned NOT NULL,
  `idempotency_key` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `reason` varchar(500) NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`return_number`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`idempotency_key`),
  KEY `organization_id_4` (`organization_id`,`sale_id`),
  KEY `organization_id_5` (`organization_id`,`transaction_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  CONSTRAINT `retail_returns_ibfk_1` FOREIGN KEY (`organization_id`, `sale_id`) REFERENCES `retail_sales` (`organization_id`, `id`),
  CONSTRAINT `retail_returns_ibfk_2` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `retail_returns_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `retail_sale_lines`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_sale_lines` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `sale_id` int(10) unsigned NOT NULL,
  `product_id` bigint(20) unsigned NOT NULL,
  `quantity` decimal(14,3) NOT NULL,
  `unit_price` decimal(14,2) NOT NULL,
  `unit_cost` decimal(14,4) NOT NULL,
  `line_total` decimal(14,2) NOT NULL,
  `returned_quantity` decimal(14,3) NOT NULL DEFAULT 0.000,
  PRIMARY KEY (`id`),
  UNIQUE KEY `sale_id` (`sale_id`,`product_id`),
  KEY `organization_id` (`organization_id`,`sale_id`),
  KEY `product_id` (`product_id`),
  CONSTRAINT `retail_sale_lines_ibfk_1` FOREIGN KEY (`organization_id`, `sale_id`) REFERENCES `retail_sales` (`organization_id`, `id`),
  CONSTRAINT `retail_sale_lines_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `retail_sales`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `retail_sales` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `sale_number` varchar(40) NOT NULL,
  `location_id` int(10) unsigned NOT NULL,
  `customer_person_id` int(10) unsigned DEFAULT NULL,
  `total` decimal(14,2) NOT NULL,
  `cost_total` decimal(14,2) NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'posted',
  `transaction_id` int(10) unsigned NOT NULL,
  `idempotency_key` varchar(100) NOT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`sale_number`),
  UNIQUE KEY `organization_id_3` (`organization_id`,`idempotency_key`),
  KEY `organization_id_4` (`organization_id`,`location_id`),
  KEY `organization_id_5` (`organization_id`,`customer_person_id`),
  KEY `organization_id_6` (`organization_id`,`transaction_id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `retail_sales_org_date_status_idx` (`organization_id`,`created_at`,`status`),
  CONSTRAINT `retail_sales_ibfk_1` FOREIGN KEY (`organization_id`, `location_id`) REFERENCES `inventory_locations` (`organization_id`, `id`),
  CONSTRAINT `retail_sales_ibfk_2` FOREIGN KEY (`organization_id`, `customer_person_id`) REFERENCES `people` (`organization_id`, `id`),
  CONSTRAINT `retail_sales_ibfk_3` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`),
  CONSTRAINT `retail_sales_ibfk_4` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `role_permissions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `role_permissions` (
  `role_id` int(10) unsigned NOT NULL,
  `permission_id` smallint(5) unsigned NOT NULL,
  PRIMARY KEY (`role_id`,`permission_id`),
  KEY `role_permissions_permission_fk` (`permission_id`),
  CONSTRAINT `role_permissions_permission_fk` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE,
  CONSTRAINT `role_permissions_role_fk` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `roles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `roles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `key` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL,
  `description` varchar(500) DEFAULT NULL,
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `roles_org_key_uq` (`organization_id`,`key`),
  UNIQUE KEY `roles_org_name_uq` (`organization_id`,`name`),
  UNIQUE KEY `roles_org_id_uq` (`organization_id`,`id`),
  KEY `roles_org_name_idx` (`organization_id`,`name`),
  CONSTRAINT `roles_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `saas_billing_checkouts`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `saas_billing_checkouts` (
  `reference` char(36) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `organization_id` int(10) unsigned NOT NULL,
  `plan_id` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'pending',
  `provider_subscription_id` varchar(120) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`reference`),
  UNIQUE KEY `provider_subscription_id` (`provider_subscription_id`),
  KEY `saas_billing_checkouts_org_created_idx` (`organization_id`,`created_at`),
  CONSTRAINT `sbc_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `saas_invoices`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `saas_invoices` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `invoice_number` varchar(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `plan_id` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `amount` decimal(10,2) NOT NULL,
  `currency` char(3) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'USD',
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'paid',
  `provider_ref` varchar(120) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `period_start` timestamp(3) NOT NULL,
  `period_end` timestamp(3) NOT NULL,
  `paid_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `saas_invoices_number_uq` (`invoice_number`),
  KEY `saas_invoices_org_idx` (`organization_id`,`created_at`),
  CONSTRAINT `si_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `saas_payment_webhook_events`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `saas_payment_webhook_events` (
  `event_id` varchar(160) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `event_type` varchar(100) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `payload_json` longtext NOT NULL,
  `processed_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`event_id`),
  KEY `saas_payment_events_unprocessed_idx` (`processed_at`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `saas_signup_rate_limits`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `saas_signup_rate_limits` (
  `ip_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `window_started_at` timestamp(3) NOT NULL,
  `attempts` smallint(5) unsigned NOT NULL DEFAULT 0,
  PRIMARY KEY (`ip_hash`),
  KEY `saas_signup_rate_limits_window_idx` (`window_started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `schema_migrations`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `schema_migrations` (
  `filename` varchar(255) NOT NULL,
  `applied_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `security_audit_logs`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `security_audit_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned DEFAULT NULL,
  `actor_user_id` int(10) unsigned DEFAULT NULL,
  `target_user_id` int(10) unsigned DEFAULT NULL,
  `event_type` varchar(100) NOT NULL,
  `metadata` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (json_valid(`metadata`)),
  `request_id` varchar(100) DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `security_audit_logs_actor_fk` (`actor_user_id`),
  KEY `security_audit_logs_org_created_idx` (`organization_id`,`created_at`),
  KEY `security_audit_logs_target_created_idx` (`target_user_id`,`created_at`),
  CONSTRAINT `security_audit_logs_actor_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `security_audit_logs_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `security_audit_logs_target_fk` FOREIGN KEY (`target_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `staff_message_participants`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `staff_message_participants` (
  `organization_id` int(10) unsigned NOT NULL,
  `thread_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `joined_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `last_read_at` timestamp(3) NULL DEFAULT NULL,
  PRIMARY KEY (`organization_id`,`thread_id`,`user_id`),
  KEY `staff_participants_user_idx` (`organization_id`,`user_id`,`thread_id`),
  CONSTRAINT `staff_message_participants_ibfk_1` FOREIGN KEY (`organization_id`, `thread_id`) REFERENCES `staff_message_threads` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `staff_message_participants_ibfk_2` FOREIGN KEY (`organization_id`, `user_id`) REFERENCES `organization_memberships` (`organization_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `staff_message_threads`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `staff_message_threads` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `subject` varchar(160) NOT NULL,
  `created_by_user_id` int(10) unsigned NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `organization_id_2` (`organization_id`,`created_by_user_id`),
  KEY `staff_threads_org_updated_idx` (`organization_id`,`updated_at`),
  CONSTRAINT `staff_message_threads_ibfk_1` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `staff_message_threads_ibfk_2` FOREIGN KEY (`organization_id`, `created_by_user_id`) REFERENCES `organization_memberships` (`organization_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `staff_messages`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `staff_messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `thread_id` int(10) unsigned NOT NULL,
  `sender_user_id` int(10) unsigned NOT NULL,
  `body` text NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `organization_id_2` (`organization_id`,`sender_user_id`),
  KEY `staff_messages_thread_created_idx` (`organization_id`,`thread_id`,`created_at`,`id`),
  CONSTRAINT `staff_messages_ibfk_1` FOREIGN KEY (`organization_id`, `thread_id`) REFERENCES `staff_message_threads` (`organization_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `staff_messages_ibfk_2` FOREIGN KEY (`organization_id`, `sender_user_id`) REFERENCES `organization_memberships` (`organization_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `trainer_availability`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `trainer_availability` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `trainer_id` int(10) unsigned NOT NULL,
  `weekday` tinyint(3) unsigned NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`trainer_id`,`weekday`,`start_time`,`end_time`),
  CONSTRAINT `trainer_availability_ibfk_1` FOREIGN KEY (`organization_id`, `trainer_id`) REFERENCES `trainer_profiles` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `trainer_member_assignments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `trainer_member_assignments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `trainer_id` int(10) unsigned NOT NULL,
  `member_id` int(10) unsigned NOT NULL,
  `start_date` date NOT NULL,
  `end_date` date DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `notes` varchar(1000) DEFAULT NULL,
  `created_by_user_id` int(10) unsigned DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  KEY `created_by_user_id` (`created_by_user_id`),
  KEY `organization_id_2` (`organization_id`,`trainer_id`,`status`),
  KEY `organization_id_3` (`organization_id`,`member_id`,`status`),
  CONSTRAINT `trainer_member_assignments_ibfk_1` FOREIGN KEY (`organization_id`, `trainer_id`) REFERENCES `trainer_profiles` (`organization_id`, `id`),
  CONSTRAINT `trainer_member_assignments_ibfk_2` FOREIGN KEY (`organization_id`, `member_id`) REFERENCES `gym_members` (`organization_id`, `id`),
  CONSTRAINT `trainer_member_assignments_ibfk_3` FOREIGN KEY (`created_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `trainer_profiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `trainer_profiles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `employee_id` int(10) unsigned NOT NULL,
  `specializations` varchar(1000) DEFAULT NULL,
  `qualifications` varchar(1000) DEFAULT NULL,
  `experience_years` smallint(5) unsigned NOT NULL DEFAULT 0,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`employee_id`),
  KEY `organization_id_3` (`organization_id`,`status`),
  CONSTRAINT `trainer_profiles_ibfk_1` FOREIGN KEY (`organization_id`, `employee_id`) REFERENCES `employee_profiles` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `user_credentials`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_credentials` (
  `user_id` int(10) unsigned NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `password_changed_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `user_credentials_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `user_sessions`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `user_sessions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `token_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `csrf_hash` char(64) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `expires_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  `revoked_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_sessions_token_uq` (`token_hash`),
  KEY `user_sessions_user_expiry_idx` (`user_id`,`expires_at`),
  CONSTRAINT `user_sessions_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `users`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `username` varchar(100) DEFAULT NULL,
  `email` varchar(320) NOT NULL,
  `display_name` varchar(150) NOT NULL,
  `father_name` varchar(150) DEFAULT NULL,
  `phone` varchar(40) DEFAULT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'active',
  `last_login_at` timestamp(3) NULL DEFAULT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `users_email_uq` (`email`),
  UNIQUE KEY `users_username_uq` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `vendor_payments`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `vendor_payments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `bill_id` int(10) unsigned NOT NULL,
  `amount` decimal(14,2) NOT NULL,
  `transaction_id` int(10) unsigned NOT NULL,
  `idempotency_key` varchar(100) NOT NULL,
  `paid_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `organization_id` (`organization_id`,`id`),
  UNIQUE KEY `organization_id_2` (`organization_id`,`idempotency_key`),
  KEY `organization_id_3` (`organization_id`,`bill_id`),
  KEY `organization_id_4` (`organization_id`,`transaction_id`),
  CONSTRAINT `vendor_payments_ibfk_1` FOREIGN KEY (`organization_id`, `bill_id`) REFERENCES `purchase_bills` (`organization_id`, `id`),
  CONSTRAINT `vendor_payments_ibfk_2` FOREIGN KEY (`organization_id`, `transaction_id`) REFERENCES `accounting_transactions` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
DROP TABLE IF EXISTS `vendor_profiles`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8mb4 */;
CREATE TABLE `vendor_profiles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `organization_id` int(10) unsigned NOT NULL,
  `person_id` int(10) unsigned DEFAULT NULL,
  `vendor_type` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'company',
  `company_name` varchar(180) NOT NULL,
  `tax_id` varchar(50) CHARACTER SET ascii COLLATE ascii_general_ci DEFAULT NULL,
  `email` varchar(320) DEFAULT NULL,
  `phone` varchar(40) DEFAULT NULL,
  `contact_person_name` varchar(150) DEFAULT NULL,
  `address` text DEFAULT NULL,
  `status` varchar(20) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL DEFAULT 'active',
  `created_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3),
  `updated_at` timestamp(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `vendor_profiles_org_id_uq` (`organization_id`,`id`),
  KEY `vendor_profiles_person_fk` (`organization_id`,`person_id`),
  KEY `vendor_profiles_org_status_idx` (`organization_id`,`status`,`created_at`),
  CONSTRAINT `vendor_profiles_org_fk` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`id`),
  CONSTRAINT `vendor_profiles_person_fk` FOREIGN KEY (`organization_id`, `person_id`) REFERENCES `people` (`organization_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

/*M!999999\- enable the sandbox mode */ 

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

LOCK TABLES `permissions` WRITE;
/*!40000 ALTER TABLE `permissions` DISABLE KEYS */;
INSERT IGNORE INTO `permissions` VALUES
(1,'products.read','View products'),
(2,'products.create','Create products'),
(3,'products.update','Edit products'),
(4,'products.delete','Delete products'),
(5,'users.read','View staff accounts'),
(6,'users.create','Create staff accounts'),
(7,'users.update','Edit staff account profiles'),
(8,'users.status.manage','Activate or deactivate staff accounts'),
(9,'users.roles.manage','Assign roles to staff accounts'),
(10,'users.password_reset','Set a new password for a staff account'),
(11,'roles.read','View organization roles'),
(12,'roles.create','Create organization roles'),
(13,'roles.update','Edit organization roles'),
(14,'roles.delete','Delete unassigned non-system roles'),
(15,'roles.permissions_manage','Manage role permissions'),
(16,'members.read','View gym member profiles'),
(17,'members.create','Create gym member profiles'),
(18,'members.update','Edit gym member profiles'),
(19,'members.status.manage','Activate or deactivate gym member profiles'),
(20,'members.archive','Archive gym member profiles'),
(21,'membership_plans.read','View membership plans'),
(22,'membership_plans.create','Create membership plans'),
(23,'membership_plans.update','Edit membership plans'),
(24,'membership_plans.status.manage','Activate or deactivate membership plans'),
(25,'subscriptions.read','View member subscriptions'),
(26,'subscriptions.create','Assign plans to members'),
(27,'subscriptions.renew','Renew member subscriptions'),
(28,'subscriptions.cancel','Cancel member subscriptions'),
(29,'attendance.read','View attendance and reports'),
(30,'attendance.check_in','Check members in'),
(31,'admissions.view','View admissions'),
(32,'admissions.create','Create admissions'),
(33,'admissions.edit','Edit admission drafts'),
(34,'admissions.cancel','Cancel and reverse admissions'),
(35,'customers.ledger.view','View customer ledgers and statements'),
(36,'customers.payment.receive','Receive customer payments'),
(37,'vouchers.view','View accounting vouchers'),
(38,'vouchers.create','Create vouchers through approved workflows'),
(39,'vouchers.cancel','Cancel eligible vouchers'),
(40,'vouchers.reverse','Reverse posted vouchers'),
(41,'accounting.ledger.view','View accounting ledgers'),
(42,'accounting.transaction.view','View accounting transactions'),
(43,'accounting.transaction.create','Create accounting ledgers and transactions'),
(44,'accounting.reports.view','View accounting reports'),
(45,'accounting.reports.export','Export accounting reports'),
(46,'hr.departments.read','View gym staff departments'),
(47,'hr.departments.create','Create gym staff departments'),
(48,'hr.departments.update','Edit gym staff departments'),
(49,'hr.departments.status.manage','Activate or deactivate gym staff departments'),
(74,'people.read','View person profiles'),
(75,'people.create','Create person profiles'),
(76,'people.update','Edit person profiles'),
(77,'employees.read','View employee profiles'),
(78,'employees.create','Create employee profiles'),
(79,'employees.update','Edit employee profiles'),
(80,'customers.read','View retail customer profiles'),
(81,'customers.create','Create retail customer profiles'),
(82,'customers.update','Edit retail customer profiles'),
(83,'vendors.read','View vendor profiles'),
(84,'vendors.create','Create vendor profiles'),
(85,'vendors.update','Edit vendor profiles'),
(86,'accounting.accounts.manage','Manage the chart of accounts'),
(87,'accounting.vouchers.manage','Create and edit draft vouchers'),
(88,'accounting.vouchers.post','Post balanced vouchers'),
(89,'hr.employees.manage','Manage employee records'),
(90,'hr.attendance.read','View employee attendance'),
(91,'hr.attendance.manage','Record and correct employee attendance'),
(92,'hr.leave.read','View leave requests'),
(93,'hr.leave.manage','Manage leave requests'),
(94,'hr.leave.review','Approve or reject leave requests'),
(95,'hr.tasks.read','View employee tasks'),
(96,'hr.tasks.manage','Manage employee tasks'),
(97,'hr.payroll.read','View payroll'),
(98,'hr.payroll.manage','Calculate and manage payroll'),
(99,'hr.payroll.approve','Approve payroll'),
(100,'hr.loans.read','View employee loans'),
(101,'hr.loans.manage','Manage employee loans and repayments'),
(102,'trainers.read','View trainers and assignments'),
(103,'trainers.manage','Manage trainers, availability, and assignments'),
(104,'attendance.check_out','Check gym members out'),
(105,'inventory.read','View inventory and stock movements'),
(106,'inventory.manage','Manage inventory items'),
(107,'inventory.adjust','Post stock adjustments'),
(108,'purchasing.read','View purchasing records'),
(109,'purchasing.manage','Create and edit purchase orders'),
(110,'purchasing.approve','Approve purchase orders and bills'),
(111,'purchasing.receive','Post goods receipts'),
(112,'purchasing.pay','Pay vendor bills'),
(113,'retail.read','View retail sales'),
(114,'retail.sell','Post retail sales'),
(115,'retail.refund','Post retail returns'),
(116,'inventory.accounting.configure','Configure inventory accounting mappings'),
(117,'files.read','View files and folders'),
(118,'files.manage','Upload and manage files'),
(119,'files.sensitive','Access sensitive HR documents'),
(120,'attendance.correct','Correct member attendance with an audit trail'),
(121,'reports.view','View operational reports'),
(122,'reports.financial','View financial reports'),
(123,'reports.hr_sensitive','View payroll and employee loan reports'),
(124,'reports.export','Export permitted reports'),
(125,'inventory.transfer','Transfer stock between locations'),
(126,'purchasing.reverse','Reverse receipts and supplier bills and post purchase returns'),
(127,'hr.payroll.reverse','Reverse approved payroll recognition and payments'),
(128,'settings.appearance.manage','Manage organization appearance settings'),
(129,'cleaner.tasks.read','View facility cleaning checklist'),
(130,'cleaner.tasks.manage','Update and manage facility cleaning tasks'),
(131,'member.portal.read','Access personal gym member portal'),
(132,'pos.sell','Use quick retail & service POS'),
(133,'trainer.plans.manage','Create and manage member workout and diet plans');
/*!40000 ALTER TABLE `permissions` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

