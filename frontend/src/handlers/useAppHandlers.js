import {
    fetchContacts,
    fetchMessages,
    fetchTemplates,
    fetchCampaigns,
    fetchConversation,
    fetchEmails,
    fetchEmailsByContact,
    sendMessage,
    sendEmail,
    createTemplate,
    createCampaign,
    sendCampaign,
    createContact,
    deleteTemplate,
    updateTemplate,
    deleteCampaign,
    updateContact,
    deleteContact,
    deleteMessageById,
    deleteConversationByContact,
    deleteEmailById,
    deleteEmailsByContact,
    updateCampaign,
} from "../api/api";

export function useAppHandlers({
    setContacts,
    setMessages,
    setTemplates,
    setCampaigns,
    setEmails,
    setSelectedContact,
    setConversation,
    setEmailMessages,
    setLoadingConversation,
    setLoadingEmails,
    setMessageForm,
    setTemplateForm,
    setCampaignForm,
    setContactForm,
    setEmailForm,
    setAlert,
    selectedContact,
    contacts,
    editingContact,
    setEditingContact,
}) {
    const showAlert = (variant, message) => {
        setAlert({ variant, message });
        setTimeout(() => setAlert(null), 4000);
    };

    const resetTemplateForm = () => {
        setTemplateForm({
            userId: "user123",
            name: "",
            category: "general",
            body: "",
        });
    };

    const resetContactForm = () => {
        setContactForm({
            userId: "user123",
            firstName: "",
            lastName: "",
            phone: "",
            email: "",
            birthday: "",
            tags: "",
            notes: "",
            clientNeeds: [],
            smsMarketingConsent: false,
            smsOptedOut: false,
            emailMarketingConsent: false,
            emailOptedOut: false,
            customFields: {},
        });
    };

    const resetCampaignForm = () => {
        setCampaignForm({
            userId: "user123",
            name: "",
            subject: "",
            type: "sms",
            templateId: "",
            contactIds: [],
            scheduledAt: "",
        });
    };

    const resetMessageForm = () => {
        setMessageForm(prev => ({
            ...prev,
            body: "",
            templateId: "",
            mediaIds: [],
        }));
    };

    const resetEmailForm = () => {
        setEmailForm(prev => ({
            ...prev,
            subject: "",
            body: "",
            templateId: "",
        }));
    };

    const loadData = async () => {
        const results = await Promise.allSettled([
            fetchContacts(),
            fetchMessages(),
            fetchTemplates(),
            fetchCampaigns(),
            fetchEmails(),
        ]);

        const [contactsRes, messagesRes, templatesRes, campaignsRes, emailsRes] = results;
        const failures = [];

        if (contactsRes.status === "fulfilled") setContacts(Array.isArray(contactsRes.value) ? contactsRes.value : []);
        else { console.error("fetchContacts failed:", contactsRes.reason); failures.push("contacts"); }

        if (messagesRes.status === "fulfilled") setMessages(Array.isArray(messagesRes.value) ? messagesRes.value : []);
        else { console.error("fetchMessages failed:", messagesRes.reason); failures.push("messages"); }

        if (templatesRes.status === "fulfilled") setTemplates(Array.isArray(templatesRes.value) ? templatesRes.value : []);
        else { console.error("fetchTemplates failed:", templatesRes.reason); failures.push("templates"); }

        if (campaignsRes.status === "fulfilled") setCampaigns(Array.isArray(campaignsRes.value) ? campaignsRes.value : []);
        else { console.error("fetchCampaigns failed:", campaignsRes.reason); failures.push("campaigns"); }

        if (emailsRes.status === "fulfilled") setEmails(Array.isArray(emailsRes.value) ? emailsRes.value : []);
        else { console.error("fetchEmails failed:", emailsRes.reason); failures.push("emails"); }

        if (failures.length > 0) {
            showAlert("danger", `Could not load: ${failures.join(", ")}. Check connection & VITE_API_URL.`);
        }
    };

    const refreshSelectedConversation = async contactId => {
        if (!contactId) return;
        const data = await fetchConversation(contactId);
        setConversation(data);
    };

    const refreshSelectedEmails = async contactId => {
        if (!contactId) return;
        const emailData = await fetchEmailsByContact(contactId);
        setEmailMessages(emailData);
    };

    const handleSelectContact = async contact => {
        setSelectedContact(contact);

        setMessageForm(prev => ({
            ...prev,
            contactId: contact._id,
        }));

        setEmailForm(prev => ({
            ...prev,
            contactId: contact._id,
            toEmail: contact.email || "",
        }));

        // Contact details and documents must remain usable even if either
        // conversation API fails. Load independently and always clear loading.
        setLoadingConversation(true);
        setLoadingEmails(true);

        const [conversationResult, emailResult] = await Promise.allSettled([
            fetchConversation(contact._id),
            fetchEmailsByContact(contact._id),
        ]);

        setConversation(
            conversationResult.status === "fulfilled" && Array.isArray(conversationResult.value)
                ? conversationResult.value
                : []
        );
        setEmailMessages(
            emailResult.status === "fulfilled" && Array.isArray(emailResult.value)
                ? emailResult.value
                : []
        );

        if (conversationResult.status === "rejected") {
            console.error("Contact SMS history failed:", conversationResult.reason);
        }
        if (emailResult.status === "rejected") {
            console.error("Contact email history failed:", emailResult.reason);
        }

        setLoadingConversation(false);
        setLoadingEmails(false);
    };

    const handleSendMessage = async (e, messageForm) => {
        e.preventDefault();
        const result = await sendMessage(messageForm);
        resetMessageForm();
        await loadData();

        // When staff send a message, keep the contact's notes in sync so the
        // AI prep brief / CRM notes reflect outreach history automatically.
        if (messageForm.contactId && result) {
            try {
                const stamp = new Date().toLocaleString();
                const noteText = `Message sent: ${messageForm.body || ""}`.trim();
                const existingNotes = selectedContact?.notes || "";
                await updateContact(messageForm.contactId, {
                    notes: existingNotes ? `${existingNotes}\n${noteText}` : noteText,
                });
            } catch (error) {
                console.error("Failed to add sent message to notes:", error);
            }
        }

        if (selectedContact) {
            await refreshSelectedConversation(selectedContact._id);
        }

        showAlert("success", "Message sent successfully");
    };

    const handleSendEmail = async (e, emailForm) => {
        e.preventDefault();
        await sendEmail(emailForm);
        resetEmailForm();

        if (selectedContact) {
            await refreshSelectedEmails(selectedContact._id);
        }

        await loadData();
        showAlert("success", "Email sent successfully");
    };

    const handleCreateTemplate = async (e, templateForm) => {
        e.preventDefault();
        try {
            const created = await createTemplate(templateForm);
            if (created && created._id) {
                setTemplates((prev) => [created, ...prev.filter((t) => t._id !== created._id)]);
            }
            resetTemplateForm();
            await loadData();
            showAlert("success", "Template created");
        } catch (error) {
            showAlert("danger", error.message || "Could not create template.");
        }
    };

    const handleCreateContact = async (e, contactForm) => {
        e.preventDefault();

        if (editingContact) {
            await updateContact(editingContact._id, contactForm);
            setEditingContact(null);
            showAlert("success", "Contact updated");
        } else {
            await createContact(contactForm);
            showAlert("success", "Contact added");
        }

        resetContactForm();
        await loadData();
    };

    const handleEditContact = contact => {
        setEditingContact(contact);

        setContactForm({
            userId: contact.userId || "user123",
            firstName: contact.firstName || "",
            lastName: contact.lastName || "",
            phone: contact.phone || "",
            email: contact.email || "",
            birthday: contact.birthday
              ? new Date(contact.birthday).toISOString().slice(0, 10)
              : "",
            tags: contact.tags || "",
            notes: contact.notes || "",
            clientNeeds: Array.isArray(contact.clientNeeds) ? contact.clientNeeds : [],
            smsMarketingConsent: !!contact.smsMarketingConsent,
            smsOptedOut: !!contact.smsOptedOutAt,
            emailMarketingConsent: !!contact.emailMarketingConsent,
            emailOptedOut: !!contact.emailOptedOutAt,
            customFields: contact.customFields || {},
        });
    };

    const handleSaveSummaryToNotes = async (contactId, summary) => {
        if (!contactId || !summary) return;
        try {
            const contact =
                contacts.find((c) => String(c._id) === String(contactId)) ||
                (selectedContact && String(selectedContact._id) === String(contactId)
                    ? selectedContact
                    : null);
            if (!contact) {
                showAlert("danger", "Contact not loaded. Please reselect it and try again.");
                return;
            }
            const existing = contact.notes || "";
            const newNotes = existing
                ? `${existing}\n\nAI Summary: ${summary}`
                : `AI Summary: ${summary}`;
            const updated = await updateContact(contactId, { notes: newNotes });
            if (updated) {
                setContacts((prev) =>
                    prev.map((item) =>
                        String(item._id) === String(contactId) ? { ...item, ...updated } : item
                    )
                );
                setSelectedContact((prev) =>
                    prev && String(prev._id) === String(contactId)
                        ? { ...prev, ...updated }
                        : prev
                );
            }
            await loadData();
            showAlert("success", "Summary saved to notes.");
        } catch (error) {
            showAlert("danger", error.message || "Could not save summary.");
        }
    };

    const handleCancelEditContact = () => {
        setEditingContact(null);
        resetContactForm();
    };

    const handleDeleteContact = async contactId => {
        await deleteContact(contactId);
        await loadData();

        if (selectedContact && selectedContact._id === contactId) {
            setSelectedContact(null);
            setConversation([]);
            setEmailMessages([]);
        }

        showAlert("danger", "Contact deleted");
    };

    const handleToggleContact = contactId => {
        setCampaignForm(prev => ({
            ...prev,
            contactIds: prev.contactIds.includes(contactId)
                ? prev.contactIds.filter(id => id !== contactId)
                : [...prev.contactIds, contactId],
        }));
    };

    const handleCreateCampaign = async (e, campaignForm) => {
        e.preventDefault();
        try {
            const created = await createCampaign(campaignForm);
            if (created && created._id) {
                setCampaigns((prev) => [created, ...prev.filter((c) => c._id !== created._id)]);
            }
            resetCampaignForm();
            await loadData();
            showAlert("success", "Campaign created");
        } catch (error) {
            showAlert("danger", error.message || "Could not create campaign.");
        }
    };

    const handleUpdateCampaign = async (campaignId, payload) => {
        await updateCampaign(campaignId, payload);
        await loadData();
        showAlert("success", "Campaign updated");
    };

    const handleSendCampaign = async campaignId => {
        try {
            const result = await sendCampaign(campaignId);
            await loadData();
            showAlert("success", result?.message || "Campaign sent");
        } catch (error) {
            showAlert("danger", error.message || "Could not send campaign.");
        }
    };

    const handleDeleteTemplate = async templateId => {
        await deleteTemplate(templateId);
        await loadData();
        showAlert("danger", "Template deleted");
    };

    const handleUpdateTemplate = async (templateId, payload) => {
        await updateTemplate(templateId, payload);
        await loadData();
        showAlert("success", "Template updated");
    };

    const handleDeleteCampaign = async campaignId => {
        await deleteCampaign(campaignId);
        await loadData();
        showAlert("danger", "Campaign deleted");
    };

    const handleDeleteMessage = async messageId => {
        await deleteMessageById(messageId);

        if (selectedContact) {
            await refreshSelectedConversation(selectedContact._id);
        }

        await loadData();
        showAlert("danger", "Message deleted");
    };

    const handleDeleteConversation = async contactId => {
        await deleteConversationByContact(contactId);

        if (selectedContact && selectedContact._id === contactId) {
            setConversation([]);
        }

        await loadData();
        showAlert("danger", "Conversation deleted");
    };

    const handleDeleteEmail = async emailId => {
        await deleteEmailById(emailId);

        if (selectedContact) {
            await refreshSelectedEmails(selectedContact._id);
        }

        await loadData();
        showAlert("danger", "Email deleted");
    };

    const handleDeleteEmailConversation = async contactId => {
        await deleteEmailsByContact(contactId);

        if (selectedContact && selectedContact._id === contactId) {
            setEmailMessages([]);
        }

        await loadData();
        showAlert("danger", "Email conversation deleted");
    };

    return {
        loadData,
        handleSelectContact,
        handleSendMessage,
        handleSendEmail,
        handleCreateTemplate,
        handleCreateContact,
        handleEditContact,
        handleSaveSummaryToNotes,
        handleCancelEditContact,
        handleDeleteContact,
        handleToggleContact,
        handleCreateCampaign,
        handleUpdateCampaign,
        handleSendCampaign,
        handleDeleteTemplate,
        handleUpdateTemplate,
        handleDeleteCampaign,
        handleDeleteMessage,
        handleDeleteConversation,
        handleDeleteEmail,
        handleDeleteEmailConversation,
    };
}
