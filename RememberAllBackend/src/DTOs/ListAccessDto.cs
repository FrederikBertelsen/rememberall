namespace RememberAll.src.DTOs;

public record ListAccessDto
(
    Guid Id,
    Guid UserId,
    string UserName,
    string UserEmail,
    Guid ListId,
    string ListName
);